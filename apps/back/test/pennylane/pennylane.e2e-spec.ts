import { ConfigModule } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import { CompanyRepository } from '../../src/companies/index.js';
import {
  PennylaneAccountService,
  PennylaneRejectedError,
  PennylaneInvoicesService,
  PennylaneModule,
  PennylaneSuppliersService,
  PennylaneTransactionsService,
} from '../../src/pennylane/index.js';
// not public (the module exports its services only): to read an invoice back
import { PennylaneClient } from '../../src/pennylane/pennylane.client.js';

/**
 * Against a real Pennylane sandbox: `npm run test:e2e`. Checks what the
 * import relies on and the docs leave unclear (decision 013). Every run
 * creates a supplier and invoices in the sandbox company, named
 * `heyjustin-test-<run>`.
 *
 * PENNYLANE_SANDBOX_TOKEN, never a production token: these tests write.
 * Skipped without it.
 */
const token = process.env.PENNYLANE_SANDBOX_TOKEN?.trim() ?? '';

const run = `heyjustin-test-${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}`;

/** The parts of a supplier invoice read back here. */
interface SupplierInvoiceBody {
  id: number;
  external_reference: string | null;
  currency_amount: string;
  currency_tax: string;
  supplier: { id: number } | null;
  /** YYYY-MM-DD */
  date: string;
  /** YYYY-MM-DD */
  deadline: string;
  /** `complete` (`validation_needed` when imported as incomplete) */
  accounting_status: string;
  reconciled: boolean;
  paid: boolean;
  payment_status: string;
}

/** The parts of a bank transaction read here. */
interface TransactionBody {
  id: number;
  date: string;
  amount: string;
  currency_amount: string;
  label: string | null;
  attachment_required: boolean;
  /** what remains to justify: the amount, unsigned, before any match */
  outstanding_balance: string | null;
  bank_account: { id: number };
}

interface Page<T> {
  items: T[];
  has_more: boolean;
}

/**
 * A one-page PDF with its own text: a different file each time, so
 * Pennylane's duplicate file detection, if any, does not interfere.
 */
function receiptPdf(text: string): Buffer {
  const content = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets
    .map((o) => `${String(o).padStart(10, '0')} 00000 n \n`)
    .join('');
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

describe.skipIf(!token)('Pennylane sandbox', () => {
  /** Any id: its token is the sandbox's (the company repository is replaced). */
  const companyId = 'sandbox';
  let moduleRef: TestingModule;
  let accountService: PennylaneAccountService;
  let suppliersService: PennylaneSuppliersService;
  let invoicesService: PennylaneInvoicesService;
  let transactionsService: PennylaneTransactionsService;
  let client: PennylaneClient;
  let supplierId: number;

  beforeAll(async () => {
    // the real module and its config (PENNYLANE_BASE_URL, from .env if set)
    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PennylaneModule,
      ],
    })
      // every company's token is the sandbox's: no database needed
      .overrideProvider(CompanyRepository)
      .useValue({ findPennylaneToken: async () => token })
      .compile();
    accountService = moduleRef.get(PennylaneAccountService);
    suppliersService = moduleRef.get(PennylaneSuppliersService);
    invoicesService = moduleRef.get(PennylaneInvoicesService);
    transactionsService = moduleRef.get(PennylaneTransactionsService);
    client = moduleRef.get(PennylaneClient);
  });

  afterAll(async () => {
    await moduleRef?.close();
  });

  const upload = (label: string) =>
    invoicesService.uploadFile(companyId, {
      data: receiptPdf(`${run} ${label}`),
      mimeType: 'application/pdf',
      filename: null,
    });

  const importInvoice = async (
    label: string,
    overrides: Partial<
      Parameters<PennylaneInvoicesService['importSupplierInvoice']>[1]
    > = {},
  ) =>
    invoicesService.importSupplierInvoice(companyId, {
      fileAttachmentId: await upload(label),
      supplierId,
      issuedOn: new Date('2026-11-20T00:00:00Z'),
      dueOn: new Date('2026-11-20T00:00:00Z'),
      totalCents: 1200,
      vatCents: 200,
      currency: 'EUR',
      lines: [{ vatRate: 'FR_200', totalCents: 1200, vatCents: 200 }],
      externalReference: `${run}-${label}`,
      ...overrides,
    });

  const readInvoice = (id: number) =>
    client.request<SupplierInvoiceBody>(companyId, {
      method: 'GET',
      path: `/supplier_invoices/${id}`,
    });

  it('the token has the scopes the import needs', async () => {
    const me = await accountService.whoAmI(token);
    console.info(
      `sandbox company: ${me.companyName}, scopes: ${me.scopes?.join(', ') ?? '(not listed)'}`,
    );
    expect(PennylaneAccountService.missingScopes(me)).toEqual([]);
  });

  it('creates a supplier with a name only', async () => {
    const supplier = await suppliersService.create(companyId, {
      name: run,
      vatNumber: null,
      regNo: null,
    });
    supplierId = supplier.id;
    expect(supplier.name).toBe(run);

    const listed = await suppliersService.list(companyId);
    expect(listed.map((s) => s.id)).toContain(supplierId);
  });

  it('imports a receipt at 20 % right after its upload', async () => {
    const id = await importInvoice('fr200');

    const invoice = await readInvoice(id);
    expect(invoice).toMatchObject({
      external_reference: `${run}-fr200`,
      supplier: { id: supplierId },
      accounting_status: 'complete',
    });
    expect(Number(invoice.currency_amount)).toBe(12);
    expect(Number(invoice.currency_tax)).toBe(2);
  });

  it('imports a receipt at 10 % and 20 %, one line per rate, as complete', async () => {
    // a restaurant: food at 10 %, alcohol at 20 %; the VAT of each line is
    // rounded on its own, as printed on a receipt
    const id = await importInvoice('fr100-fr200', {
      totalCents: 8960,
      vatCents: 951,
      lines: [
        { vatRate: 'FR_100', totalCents: 7159, vatCents: 651 },
        { vatRate: 'FR_200', totalCents: 1801, vatCents: 300 },
      ],
    });

    const invoice = await readInvoice(id);
    expect(invoice.accounting_status).toBe('complete');
    expect(Number(invoice.currency_amount)).toBe(89.6);
    expect(Number(invoice.currency_tax)).toBe(9.51);
  });

  it('imports a discount at 0 % as a negative exempt line, as complete', async () => {
    // a wholesaler's invoice: 5.5 % and 20 %, and a discount printed as an
    // exempt line (EXO, -0.88)
    const id = await importInvoice('exempt-discount', {
      totalCents: 15670,
      vatCents: 1234,
      lines: [
        { vatRate: 'exempt', totalCents: -88, vatCents: 0 },
        { vatRate: 'FR_55', totalCents: 12158, vatCents: 634 },
        { vatRate: 'FR_200', totalCents: 3600, vatCents: 600 },
      ],
    });

    const invoice = await readInvoice(id);
    expect(invoice.accounting_status).toBe('complete');
    expect(Number(invoice.currency_amount)).toBe(156.7);
    expect(Number(invoice.currency_tax)).toBe(12.34);
  });

  it('imports an invoice paid later with its due date', async () => {
    const id = await importInvoice('due-later', {
      dueOn: new Date('2026-12-20T00:00:00Z'),
    });

    expect(await readInvoice(id)).toMatchObject({
      date: '2026-11-20',
      deadline: '2026-12-20',
    });
  });

  it('refuses a second invoice with the same external reference', async () => {
    const externalReference = `${run}-duplicate`;
    await importInvoice('duplicate-1', { externalReference });

    const second = importInvoice('duplicate-2', { externalReference });

    // what ImportTicketService relies on to find the first one back
    await expect(second).rejects.toBeInstanceOf(PennylaneRejectedError);
  });

  /**
   * Bank matching (step 3): the matching rule is "a transaction of the same
   * day and the same amount", matched through the API (Pennylane only
   * suggests matches, it does not validate them by default).
   */
  describe('bank matching', () => {
    // a day no other test uses: the same-day lookup sees only this run's
    // transactions (and earlier runs' ones, matched already)
    const day = '2026-11-21';
    let bankAccountId: number;
    let transaction: TransactionBody;
    let invoiceId: number;

    const get = <T>(path: string) =>
      client.request<T>(companyId, { method: 'GET', path });

    it('has a bank account for the tests', async () => {
      // one account for every run, created once
      const name = 'heyjustin-test';
      const accounts = await client.listAll<{ id: number; name: string }>(
        companyId,
        { path: '/bank_accounts' },
      );
      bankAccountId =
        accounts.find((a) => a.name === name)?.id ??
        (
          await client.request<{ id: number }>(companyId, {
            method: 'POST',
            path: '/bank_accounts',
            json: { name },
          })
        ).id;
      expect(bankAccountId).toBeGreaterThan(0);
    });

    it('creates a debit as a negative amount', async () => {
      transaction = await client.request<TransactionBody>(companyId, {
        method: 'POST',
        path: '/transactions',
        json: {
          bank_account_id: bankAccountId,
          label: `CB ${run}`,
          date: day,
          amount: '-12.34',
        },
      });
      console.info(`created transaction: ${JSON.stringify(transaction)}`);
      expect(transaction).toMatchObject({
        date: day,
        bank_account: { id: bankAccountId },
      });
      expect(Number(transaction.amount)).toBe(-12.34);
    });

    it('lists the transactions between two days, both included', async () => {
      const from = new Date(day);
      const to = new Date('2026-11-22');
      const transactions = await transactionsService.listBetween(
        companyId,
        from,
        to,
      );
      expect(transactions.map((t) => t.id)).toContain(transaction.id);
      expect(transactions.every((t) => t.date >= from && t.date <= to)).toBe(
        true,
      );
    });

    it('matches the transaction to an invoice of the same amount', async () => {
      invoiceId = await importInvoice('matching', {
        issuedOn: new Date(`${day}T00:00:00Z`),
        dueOn: new Date(`${day}T00:00:00Z`),
        totalCents: 1234,
        vatCents: 206,
      });
      const before = await readInvoice(invoiceId);
      expect(before.reconciled).toBe(false);
      expect(
        (
          await get<Page<TransactionBody>>(
            `/supplier_invoices/${invoiceId}/matched_transactions`,
          )
        ).items,
      ).toEqual([]);

      await client.request<void>(companyId, {
        method: 'POST',
        path: `/supplier_invoices/${invoiceId}/matched_transactions`,
        json: { transaction_id: transaction.id },
      });

      const matched = await get<Page<TransactionBody>>(
        `/supplier_invoices/${invoiceId}/matched_transactions`,
      );
      expect(matched.items.map((t) => t.id)).toEqual([transaction.id]);
      const after = await readInvoice(invoiceId);
      expect(after).toMatchObject({ reconciled: true, paid: true });
    });

    it('reads several invoices at once, a deleted one missing', async () => {
      const missingId = 1;
      const invoices = await invoicesService.findInvoiceStatusByIds(companyId, [
        invoiceId,
        missingId,
      ]);

      // what MatchTicketsService sorts the pending tickets with
      expect(invoices).toEqual([
        { id: invoiceId, reconciled: true, archived: false },
      ]);
    });

    it('tells from the transaction that it is matched already', async () => {
      const invoices = await get<Page<{ id: number; type: string }>>(
        `/transactions/${transaction.id}/matched_invoices`,
      );
      expect(invoices.items).toEqual([
        expect.objectContaining({ id: invoiceId, type: 'supplier' }),
      ]);
      const after = await get<TransactionBody>(
        `/transactions/${transaction.id}`,
      );
      console.info(
        `transaction after matching: attachment_required=${after.attachment_required}, outstanding_balance=${after.outstanding_balance}`,
      );
    });
  });
});
