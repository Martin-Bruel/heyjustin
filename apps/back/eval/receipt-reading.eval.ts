import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { existsSync } from 'node:fs';
import { extname, join, parse } from 'node:path';
import { AiModule as NestAiModule } from '@nestjs/ai';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { DocumentReaderService } from '../src/ai/index.js';
// not public: the bench builds the model itself, to choose it per run
import { AI_MODELS } from '../src/ai/ai-models.js';
import { createModelFactory } from '../src/ai/ai-providers.js';
import type { AiConfig } from '../src/ai/ai.config.js';
import { PennylaneSuppliersService } from '../src/pennylane/index.js';
import {
  type Extraction,
  ReceiptReaderService,
  ReceiptReadingError,
} from '../src/receipts/index.js';

/**
 * The receipt reading bench: reads every receipt of eval/dataset/ with the
 * production code (prompt, schema, checks) and the model chosen for the
 * run, and compares with what should be read.
 *
 * 1. Put receipts in eval/dataset/ (gitignored: real personal data):
 *    `uta-ramen.jpg`, `edf.pdf`…
 * 2. `npm run eval:record`: reads the receipts that have no expected file
 *    yet and writes it (`uta-ramen.expected.json`) from what was read.
 * 3. Correct each expected file by hand: it is what the reading should give.
 * 4. `npm run eval`: reads every receipt and compares with its expected file.
 *
 * The run: `EVAL_MODEL` (default: AI_EXTRACTION_MODEL), `EVAL_REASONING`
 * (low | medium | high; default: the model's own), with AI_API_KEY
 * (Mistral). No known suppliers are sent: the supplier is the printed one.
 * Each run is also saved in eval/results/ (gitignored).
 */

const DATASET_DIR = 'eval/dataset';
const RESULTS_DIR = 'eval/results';
const MIME_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
};

const isRecording = process.env.EVAL_RECORD === '1';
const model =
  process.env.EVAL_MODEL?.trim() || process.env.AI_EXTRACTION_MODEL?.trim();
const reasoning = process.env.EVAL_REASONING?.trim() || null;

/** What a receipt should read as: its values, or why it is refused. */
type Expected = ExpectedValues | { errorCode: string };

type ExpectedValues = {
  supplierName: string;
  supplierVatNumber: string | null;
  supplierRegistrationNumber: string | null;
  /** YYYY-MM-DD */
  issuedOn: string;
  /** YYYY-MM-DD; the issue date for a receipt paid at once */
  dueOn: string;
  totalCents: number;
  vatCents: number;
  /** one per rate (2000 = 20%), the lowest rate first */
  vatLines: { rateBasisPoints: number; netCents: number; vatCents: number }[];
  currency: string;
};

type Result = {
  receipt: string;
  durationS: number;
  outputTokens: number;
  /** `ok`, the fields read wrong, or an error */
  verdict: string;
  read: Expected | null;
};

const toExpected = (extraction: Extraction): ExpectedValues => ({
  supplierName: extraction.supplier.name,
  supplierVatNumber: extraction.supplier.vatNumber,
  supplierRegistrationNumber: extraction.supplier.registrationNumber,
  issuedOn: extraction.issuedOn.toISOString().slice(0, 10),
  dueOn: extraction.dueOn.toISOString().slice(0, 10),
  totalCents: extraction.totalCents,
  vatCents: extraction.vatCents,
  vatLines: extraction.vatLines
    .map((line) => ({ ...line }))
    .sort((a, b) => a.rateBasisPoints - b.rateBasisPoints),
  currency: extraction.currency,
});

/** `Uta  RAMEN` and `uta ramen` are the same name; so are accents. */
const normalizeName = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** `ok`, or each field read wrong with what was read and expected. */
function compare(read: Expected, expected: Expected): string {
  if ('errorCode' in read || 'errorCode' in expected) {
    const outcome = (result: Expected) =>
      'errorCode' in result ? result.errorCode : 'read';
    return outcome(read) === outcome(expected)
      ? 'ok'
      : `${outcome(read)} ≠ ${outcome(expected)}`;
  }
  const wrongFields = Object.entries(expected)
    .filter(([field, value]) => {
      const readValue = (read as Record<string, unknown>)[field];
      return field === 'supplierName'
        ? normalizeName(String(readValue)) !== normalizeName(String(value))
        : // the VAT lines: compared as a whole
          JSON.stringify(readValue) !== JSON.stringify(value);
    })
    .map(
      ([field, value]) =>
        `${field}: ${JSON.stringify((read as Record<string, unknown>)[field])} ≠ ${JSON.stringify(value)}`,
    );
  return wrongFields.length === 0 ? 'ok' : wrongFields.join(', ');
}

describe(`Receipt reading: ${model} (reasoning: ${reasoning ?? 'default'})`, () => {
  it('reads the dataset', async () => {
    const apiKey = process.env.AI_API_KEY?.trim();
    if (!apiKey || !model) {
      throw new Error('Set AI_API_KEY and AI_EXTRACTION_MODEL (or EVAL_MODEL)');
    }
    const receipts = existsSync(DATASET_DIR)
      ? readdirSync(DATASET_DIR)
          .filter((file) => extname(file).toLowerCase() in MIME_TYPES)
          .sort()
      : [];
    const expectedPath = (receipt: string) =>
      join(DATASET_DIR, `${parse(receipt).name}.expected.json`);
    const toRead = isRecording
      ? receipts.filter((receipt) => !existsSync(expectedPath(receipt)))
      : receipts.filter((receipt) => existsSync(expectedPath(receipt)));
    if (toRead.length === 0) {
      console.log(
        isRecording
          ? `Nothing to record: every receipt of ${DATASET_DIR} has its expected file.`
          : `Nothing to compare: no receipt of ${DATASET_DIR} has its expected file (npm run eval:record).`,
      );
      return;
    }

    // output tokens of the current reading, every attempt included
    let outputTokens = 0;
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        NestAiModule.forRootAsync({
          useFactory: () => ({
            models: {
              [AI_MODELS.extraction]: createModelFactory({
                provider: 'mistral',
                apiKey,
                extractionModel: model,
                reasoningEffort: reasoning,
              } as AiConfig)(model),
            },
            // one attempt: the duration is the reading's, a failure shows
            defaults: { timeout: '180s', retry: { attempts: 1 } },
            onUsage: (event) => {
              outputTokens += event.usage.outputTokens ?? 0;
            },
            include: [],
          }),
        }),
      ],
      providers: [
        DocumentReaderService,
        ReceiptReaderService,
        // no known suppliers: the supplier is the one printed
        {
          provide: PennylaneSuppliersService,
          useValue: { list: async () => [] },
        },
      ],
    }).compile();
    const receiptReaderService = moduleRef.get(ReceiptReaderService);

    const results: Result[] = [];
    for (const receipt of toRead) {
      outputTokens = 0;
      const startedAt = Date.now();
      let read: Expected | null;
      let verdict: string;
      try {
        const extraction = await receiptReaderService.read(
          {
            data: readFileSync(join(DATASET_DIR, receipt)),
            mimeType: MIME_TYPES[extname(receipt).toLowerCase()],
            filename: receipt,
          },
          'eval',
        );
        read = toExpected(extraction);
      } catch (error) {
        if (!(error instanceof ReceiptReadingError)) throw error;
        read = { errorCode: error.code };
      }
      if (isRecording) {
        writeFileSync(
          expectedPath(receipt),
          `${JSON.stringify(read, null, 2)}\n`,
        );
        verdict = 'recorded';
      } else {
        const expected = JSON.parse(
          readFileSync(expectedPath(receipt), 'utf8'),
        ) as Expected;
        verdict = compare(read, expected);
      }
      const result = {
        receipt,
        durationS: Math.round((Date.now() - startedAt) / 100) / 10,
        outputTokens,
        verdict,
        read,
      };
      results.push(result);
      console.log(
        `${receipt}: ${result.durationS} s, ${outputTokens} tokens, ${verdict}`,
      );
    }

    const durations = results.map((result) => result.durationS);
    const summary = {
      model,
      reasoning: reasoning ?? 'default',
      receipts: results.length,
      ok: results.filter((result) => result.verdict === 'ok').length,
      medianDurationS: durations.sort((a, b) => a - b)[
        Math.floor(durations.length / 2)
      ],
      maxDurationS: Math.max(...durations),
      over25s: durations.filter((duration) => duration > 25).length,
    };
    console.table(
      results.map(({ receipt, durationS, outputTokens, verdict }) => ({
        receipt,
        durationS,
        outputTokens,
        verdict,
      })),
    );
    console.log(summary);
    mkdirSync(RESULTS_DIR, { recursive: true });
    const runName = `${new Date().toISOString().replace(/[:.]/g, '-')}-${model}-${reasoning ?? 'default'}`;
    writeFileSync(
      join(RESULTS_DIR, `${runName}.json`),
      `${JSON.stringify({ summary, results }, null, 2)}\n`,
    );
  });
});
