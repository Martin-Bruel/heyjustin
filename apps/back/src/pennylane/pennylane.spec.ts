import { Logger } from '../logging/index.js';
import {
  PennylaneConflictError,
  PennylaneError,
  PennylaneForbiddenError,
  PennylaneNotConnectedError,
  PennylaneNotFoundError,
  PennylaneRateLimitedError,
  PennylaneRejectedError,
  PennylaneUnauthorizedError,
  PennylaneUnavailableError,
  PennylaneUnsupportedFileError,
} from './errors/pennylane.error.js';
import { PennylaneClient } from './pennylane.client.js';
import { transformFrenchVatRateToPennylaneVatRate } from './models/pennylane-vat-rate.js';
import type { CompanyRepository } from '../companies/index.js';
import { PennylaneAccountService } from './services/pennylane-account.service.js';
import { PennylaneInvoicesService } from './services/pennylane-invoices.service.js';
import { PennylaneSuppliersService } from './services/pennylane-suppliers.service.js';
import { PennylaneTransactionsService } from './services/pennylane-transactions.service.js';

const BASE_URL = 'https://pennylane.test/api/external/v2';
const COMPANY_ID = 'c1';
const TOKEN = 'company-token';

/** The companies' tokens: only COMPANY_ID is connected. */
const companyRepositoryFake = {
  findPennylaneToken: async (companyId: string) =>
    companyId === COMPANY_ID ? TOKEN : null,
} as unknown as CompanyRepository;

/** The real client, without waiting between retries. */
class InstantClient extends PennylaneClient {
  readonly waits: number[] = [];
  protected override waitBeforeRetry(ms: number): number {
    this.waits.push(ms);
    return 0;
  }
}

interface SentRequest {
  method: string;
  url: URL;
  headers: Headers;
  body: RequestInit['body'];
}

/** Replaces fetch: answers in order, records what was sent. */
function fakePennylane(...responses: Response[]) {
  const sent: SentRequest[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: URL, init: RequestInit) => {
      sent.push({
        method: init.method ?? 'GET',
        url: new URL(input),
        headers: new Headers(init.headers),
        body: init.body,
      });
      const response = responses.shift();
      if (!response) throw new Error('unexpected request');
      return Promise.resolve(response);
    }),
  );
  const client = new InstantClient(
    { baseUrl: BASE_URL },
    companyRepositoryFake,
  );
  return { client, sent };
}

const json = (status: number, body: unknown, headers?: HeadersInit) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

const page = <T>(items: T[], next_cursor: string | null = null) =>
  json(200, { items, has_more: next_cursor !== null, next_cursor });

async function failureOf(promise: Promise<unknown>): Promise<PennylaneError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(PennylaneError);
    return error as PennylaneError;
  }
  throw new Error('expected a failure');
}

describe('Pennylane', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => {});
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('client', () => {
    it("calls with the company's token, and refuses a company without one", async () => {
      const { client, sent } = fakePennylane(json(200, {}));

      await client.request(COMPANY_ID, { method: 'GET', path: '/me' });
      const notConnected = client.request('not-connected', {
        method: 'GET',
        path: '/me',
      });

      expect(sent[0].headers.get('authorization')).toBe(`Bearer ${TOKEN}`);
      await expect(notConnected).rejects.toBeInstanceOf(
        PennylaneNotConnectedError,
      );
      expect(sent).toHaveLength(1);
    });

    it('sends the token as a bearer and the filter as JSON', async () => {
      const { client, sent } = fakePennylane(page([]));

      await client.listAll(COMPANY_ID, {
        path: '/suppliers',
        query: {
          filter: [{ field: 'name', operator: 'start_with', value: 'Acme' }],
        },
      });

      expect(sent[0].url.pathname).toBe('/api/external/v2/suppliers');
      expect(sent[0].headers.get('authorization')).toBe('Bearer company-token');
      expect(JSON.parse(sent[0].url.searchParams.get('filter')!)).toEqual([
        { field: 'name', operator: 'start_with', value: 'Acme' },
      ]);
      expect(sent[0].url.searchParams.get('limit')).toBe('100');
    });

    it('follows the cursor until the last page', async () => {
      const { client, sent } = fakePennylane(
        page([{ id: 1 }], 'next'),
        page([{ id: 2 }]),
      );

      await expect(
        client.listAll(COMPANY_ID, { path: '/suppliers' }),
      ).resolves.toEqual([{ id: 1 }, { id: 2 }]);
      expect(sent[1].url.searchParams.get('cursor')).toBe('next');
    });

    it('waits as told by a 429, then retries', async () => {
      const { client, sent } = fakePennylane(
        json(429, { error: 'Rate limit exceeded' }, { 'retry-after': '2' }),
        json(200, { ok: true }),
      );

      await client.request(COMPANY_ID, { method: 'GET', path: '/me' });

      expect(sent).toHaveLength(2);
      expect(client.waits).toEqual([2_000]);
    });

    it('gives up after a few 429', async () => {
      const tooMany = () => json(429, {}, { 'retry-after': '1' });
      const { client } = fakePennylane(
        tooMany(),
        tooMany(),
        tooMany(),
        tooMany(),
      );

      const error = await failureOf(
        client.request(COMPANY_ID, { method: 'GET', path: '/me' }),
      );
      expect(error).toBeInstanceOf(PennylaneRateLimitedError);
    });

    it('does not retry a 5xx: the write may have happened', async () => {
      const { client, sent } = fakePennylane(json(502, {}));

      const error = await failureOf(
        client.request(COMPANY_ID, {
          method: 'POST',
          path: '/suppliers',
          json: {},
        }),
      );
      expect(error).toBeInstanceOf(PennylaneUnavailableError);
      expect(sent).toHaveLength(1);
    });

    it.each([
      [401, PennylaneUnauthorizedError, 'PENNYLANE_UNAUTHORIZED'],
      [403, PennylaneForbiddenError, 'PENNYLANE_FORBIDDEN'],
      [404, PennylaneNotFoundError, 'PENNYLANE_NOT_FOUND'],
      [409, PennylaneConflictError, 'PENNYLANE_CONFLICT'],
      [422, PennylaneRejectedError, 'PENNYLANE_REJECTED'],
    ])('maps HTTP %s to its error', async (status, errorClass, code) => {
      const { client } = fakePennylane(json(status, { error: 'x', status }));

      const error = await failureOf(
        client.request(COMPANY_ID, { method: 'GET', path: '/me' }),
      );
      expect(error).toBeInstanceOf(errorClass);
      expect(error.code).toBe(code);
    });

    it('keeps the code and field of a validation error, never the payload or the token', async () => {
      const { client } = fakePennylane(
        json(400, {
          message: 'Invalid value',
          code: 'NotEnumInclude',
          field: 'invoice_lines.0.vat_rate',
          payload: 'Acme 12.50',
        }),
      );

      const error = await failureOf(
        client.request(COMPANY_ID, { method: 'POST', path: '/x', json: {} }),
      );

      expect(error.toLog()).toEqual({
        name: 'PennylaneRejectedError',
        message: 'Pennylane rejected the request',
        code: 'PENNYLANE_REJECTED',
        details: {
          code: 'NotEnumInclude',
          field: 'invoice_lines.0.vat_rate',
          message: 'Invalid value',
        },
      });
      expect(JSON.stringify(error.toLog())).not.toMatch(/Acme|company-token/);
      expect(error.message).toBe('Pennylane rejected the request');
    });

    it('reports a network failure as unavailable', async () => {
      vi.stubGlobal('fetch', () =>
        Promise.reject(new TypeError('fetch failed')),
      );
      const client = new InstantClient(
        { baseUrl: BASE_URL },
        companyRepositoryFake,
      );

      const error = await failureOf(
        client.request(COMPANY_ID, { method: 'GET', path: '/me' }),
      );
      expect(error).toBeInstanceOf(PennylaneUnavailableError);
    });

    it('stops calling Pennylane while it keeps failing (circuit breaker)', async () => {
      const { client, sent } = fakePennylane(
        ...Array.from({ length: 10 }, () => json(503, {})),
      );
      const get = () =>
        client.request(COMPANY_ID, { method: 'GET', path: '/me' });

      for (let call = 0; call < 10; call++) await failureOf(get());
      const error = await failureOf(get());

      expect(error).toBeInstanceOf(PennylaneUnavailableError);
      expect(sent).toHaveLength(10); // the 11th call never left
    });

    it('does not open the breaker on 4xx: they are about one request', async () => {
      const { client, sent } = fakePennylane(
        ...Array.from({ length: 11 }, () => json(401, {})),
      );

      for (let call = 0; call < 11; call++) {
        const error = await failureOf(
          client.request(COMPANY_ID, { method: 'GET', path: '/me' }),
        );
        expect(error).toBeInstanceOf(PennylaneUnauthorizedError);
      }
      expect(sent).toHaveLength(11);
    });

    it('aborts a request that takes too long', async () => {
      vi.useFakeTimers();
      try {
        vi.stubGlobal(
          'fetch',
          (_url: URL, init: RequestInit) =>
            new Promise((_, reject) =>
              init.signal?.addEventListener('abort', () =>
                reject(init.signal?.reason),
              ),
            ),
        );
        const client = new InstantClient(
          { baseUrl: BASE_URL },
          companyRepositoryFake,
        );

        const pending = failureOf(
          client.request(COMPANY_ID, { method: 'GET', path: '/me' }),
        );
        await vi.advanceTimersByTimeAsync(30_000);
        const error = await pending;

        expect(error).toBeInstanceOf(PennylaneUnavailableError);
      } finally {
        vi.useRealTimers();
      }
    });

    it('never logs the token nor the query', async () => {
      const { client } = fakePennylane(page([]));
      const debug = vi.spyOn(Logger.prototype, 'debug');

      await client.listAll(COMPANY_ID, {
        path: '/suppliers',
        query: {
          filter: [{ field: 'name', operator: 'start_with', value: 'Acme' }],
        },
      });

      expect(JSON.stringify(debug.mock.calls)).not.toMatch(
        /company-token|Acme/,
      );
    });
  });

  describe('suppliers', () => {
    it('lists every supplier with its identifiers', async () => {
      const { client } = fakePennylane(
        page([{ id: 1, name: 'easyJet', vat_number: 'GB745360068' }], 'next'),
        page([{ id: 2, name: 'Acme', vat_number: '', reg_no: '123456789' }]),
      );

      await expect(
        new PennylaneSuppliersService(client).list(COMPANY_ID),
      ).resolves.toEqual([
        { id: 1, name: 'easyJet', vatNumber: 'GB745360068', regNo: null },
        { id: 2, name: 'Acme', vatNumber: null, regNo: '123456789' },
      ]);
    });

    it('creates a supplier, with its identifiers only when known', async () => {
      const { client, sent } = fakePennylane(
        json(201, { id: 3, name: 'Acme' }),
        json(201, { id: 4, name: 'Beta', reg_no: '123456789' }),
      );
      const suppliers = new PennylaneSuppliersService(client);

      await suppliers.create(COMPANY_ID, {
        name: 'Acme',
        vatNumber: null,
        regNo: null,
      });
      await suppliers.create(COMPANY_ID, {
        name: 'Beta',
        vatNumber: 'FR40123456789',
        regNo: '123456789',
      });

      expect(sent.map((request) => JSON.parse(request.body as string))).toEqual(
        [
          { name: 'Acme' },
          { name: 'Beta', vat_number: 'FR40123456789', reg_no: '123456789' },
        ],
      );
    });
  });

  describe('invoices', () => {
    const invoice = {
      fileAttachmentId: 10,
      supplierId: 20,
      issuedOn: new Date('2026-11-01T00:00:00Z'),
      dueOn: new Date('2026-12-01T00:00:00Z'),
      totalCents: 1250,
      vatCents: 208,
      currency: 'EUR',
      lines: [{ vatRate: 'FR_200' as const, totalCents: 1250, vatCents: 208 }],
      externalReference: 'ticket-1',
    };

    it('uploads the file as multipart, with a default name', async () => {
      const { client, sent } = fakePennylane(json(201, { id: 10 }));

      await expect(
        new PennylaneInvoicesService(client).uploadFile(COMPANY_ID, {
          data: Buffer.from('jpeg bytes'),
          mimeType: 'image/jpeg',
          filename: null,
        }),
      ).resolves.toBe(10);

      const file = (sent[0].body as FormData).get('file') as File;
      expect(file.name).toBe('receipt.jpg');
      expect(file.type).toBe('image/jpeg');
      expect(Buffer.from(await file.arrayBuffer()).toString()).toBe(
        'jpeg bytes',
      );
    });

    it('refuses a file type Pennylane does not accept, without calling it', async () => {
      const { client, sent } = fakePennylane();

      const error = await failureOf(
        new PennylaneInvoicesService(client).uploadFile(COMPANY_ID, {
          data: Buffer.from(''),
          mimeType: 'image/heic',
          filename: 'IMG_1.HEIC',
        }),
      );
      expect(error).toBeInstanceOf(PennylaneUnsupportedFileError);
      expect(sent).toHaveLength(0);
    });

    it('imports the invoice with amounts as decimal strings', async () => {
      const { client, sent } = fakePennylane(json(201, { id: 30 }));

      await expect(
        new PennylaneInvoicesService(client).importSupplierInvoice(
          COMPANY_ID,
          invoice,
        ),
      ).resolves.toBe(30);

      expect(sent[0].url.pathname).toBe(
        '/api/external/v2/supplier_invoices/import',
      );
      expect(JSON.parse(sent[0].body as string)).toEqual({
        file_attachment_id: 10,
        supplier_id: 20,
        date: '2026-11-01',
        deadline: '2026-12-01',
        currency: 'EUR',
        currency_amount: '12.50',
        currency_tax: '2.08',
        currency_amount_before_tax: '10.42',
        invoice_lines: [
          {
            currency_amount: '12.50',
            currency_tax: '2.08',
            vat_rate: 'FR_200',
          },
        ],
        import_as_incomplete: false,
        external_reference: 'ticket-1',
      });
    });

    it('imports one invoice line per VAT rate', async () => {
      const { client, sent } = fakePennylane(json(201, { id: 30 }));

      await new PennylaneInvoicesService(client).importSupplierInvoice(
        COMPANY_ID,
        {
          ...invoice,
          totalCents: 8960,
          vatCents: 951,
          lines: [
            { vatRate: 'FR_100', totalCents: 7159, vatCents: 651 },
            { vatRate: 'FR_200', totalCents: 1801, vatCents: 300 },
          ],
        },
      );

      expect(JSON.parse(sent[0].body as string)).toMatchObject({
        currency_amount: '89.60',
        currency_tax: '9.51',
        currency_amount_before_tax: '80.09',
        invoice_lines: [
          {
            currency_amount: '71.59',
            currency_tax: '6.51',
            vat_rate: 'FR_100',
          },
          {
            currency_amount: '18.01',
            currency_tax: '3.00',
            vat_rate: 'FR_200',
          },
        ],
      });
    });

    it('retries while the uploaded file is not ready (409)', async () => {
      const { client, sent } = fakePennylane(
        json(409, { error: 'File not ready', status: 409 }),
        json(201, { id: 30 }),
      );

      await new PennylaneInvoicesService(client).importSupplierInvoice(
        COMPANY_ID,
        invoice,
      );

      expect(sent).toHaveLength(2);
      expect(client.waits).toEqual([2_000]);
    });

    it('matches a transaction with an invoice', async () => {
      const { client, sent } = fakePennylane(
        new Response(null, { status: 204 }),
      );
      const invoices = new PennylaneInvoicesService(client);

      await invoices.matchTransaction(COMPANY_ID, 20, 501);

      expect(sent[0].url.pathname).toBe(
        '/api/external/v2/supplier_invoices/20/matched_transactions',
      );
      expect(sent[0].method).toBe('POST');
      expect(JSON.parse(sent[0].body as string)).toEqual({
        transaction_id: 501,
      });
    });
  });

  describe('transactions', () => {
    it('lists the transactions between two days, amounts in signed cents', async () => {
      const { client, sent } = fakePennylane(
        page([
          {
            id: 500,
            date: '2026-11-21',
            amount: '-12.34',
            currency_amount: '-12.34',
            currency: 'EUR',
            label: 'CB EASYJET',
            outstanding_balance: '12.34',
          },
          {
            id: 501,
            date: '2026-11-21',
            amount: '-3.5',
            currency_amount: '-3.5',
            currency: null,
            label: null,
            outstanding_balance: '0.0',
          },
        ]),
      );

      const transactions = await new PennylaneTransactionsService(
        client,
      ).listBetween(COMPANY_ID, new Date('2026-11-18'), new Date('2026-12-11'));

      expect(transactions).toEqual([
        {
          id: 500,
          date: new Date('2026-11-21'),
          amountCents: -1234,
          currency: 'EUR',
          label: 'CB EASYJET',
          outstandingCents: 1234,
        },
        {
          id: 501,
          date: new Date('2026-11-21'),
          amountCents: -350,
          currency: 'EUR',
          label: null,
          outstandingCents: 0,
        },
      ]);
      expect(JSON.parse(sent[0].url.searchParams.get('filter')!)).toEqual([
        { field: 'date', operator: 'gteq', value: '2026-11-18' },
        { field: 'date', operator: 'lteq', value: '2026-12-11' },
      ]);
    });
  });

  describe('account', () => {
    it('reads the company of the token and the missing scopes', async () => {
      const { client, sent } = fakePennylane(
        json(200, {
          user: null,
          company: { id: 7, name: 'Acme SAS' },
          scopes: ['suppliers:all', 'transactions:all', 'file_attachments:all'],
        }),
      );

      const account = await new PennylaneAccountService(client).whoAmI(
        'a-token-not-stored',
      );

      expect(account).toMatchObject({ companyId: 7, companyName: 'Acme SAS' });
      // the token given, not a stored one
      expect(sent[0].headers.get('authorization')).toBe(
        'Bearer a-token-not-stored',
      );
      expect(PennylaneAccountService.missingScopes(account)).toEqual([
        'supplier_invoices:all',
      ]);
    });

    it('lists every scope as missing for a token without any', () => {
      expect(
        PennylaneAccountService.missingScopes({
          companyId: 7,
          companyName: 'Acme SAS',
          scopes: [],
        }),
      ).toHaveLength(4);
    });

    it('cannot tell what is missing when Pennylane does not list the scopes', async () => {
      const { client } = fakePennylane(
        json(200, { company: { id: 7, name: 'Acme SAS' } }),
      );

      const account = await new PennylaneAccountService(client).whoAmI(
        'a-token-not-stored',
      );

      expect(account.scopes).toBeNull();
      expect(PennylaneAccountService.missingScopes(account)).toBeNull();
    });
  });

  describe('VAT rates', () => {
    it.each([
      [2000, 'FR_200'],
      [1000, 'FR_100'],
      [550, 'FR_55'],
      [210, 'FR_21'],
      [0, 'exempt'],
    ])('maps %s basis points to %s', (rate, code) => {
      expect(transformFrenchVatRateToPennylaneVatRate(rate)).toBe(code);
    });

    it.each([1900, 700, null])('has no French code for %s', (rate) => {
      expect(transformFrenchVatRateToPennylaneVatRate(rate)).toBeNull();
    });
  });
});
