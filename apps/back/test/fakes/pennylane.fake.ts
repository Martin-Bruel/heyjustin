import {
  type NewPennylaneSupplier,
  PennylaneError,
  type PennylaneInvoicesService,
  type PennylaneInvoiceStatus,
  type PennylaneSupplier,
  type PennylaneSuppliersService,
  type PennylaneTransaction,
  type PennylaneTransactionsService,
  type SupplierInvoiceImport,
  PennylaneNotConnectedError,
} from '../../src/pennylane/index.js';

/**
 * Pennylane is an edge: faked by its services (the module's own spec fakes
 * HTTP), the same for every company.
 */
export function fakePennylane(
  options: {
    /** no token for the company: every call throws notConnected */
    notConnected?: boolean;
    /** the company's suppliers, or the error listing them throws */
    suppliers?: PennylaneSupplier[] | Error;
    importError?: PennylaneError;
    uploadError?: PennylaneError;
    /** the bank transactions, any day */
    transactions?: PennylaneTransaction[];
    /** invoices matched already in Pennylane, by someone else */
    reconciledElsewhere?: number[];
    /** invoices deleted in Pennylane */
    deletedInvoices?: number[];
    /** makes the transactions lookup fail */
    transactionsError?: PennylaneError;
  } = {},
) {
  const created: NewPennylaneSupplier[] = [];
  const imports: SupplierInvoiceImport[] = [];
  const matches: { invoiceId: number; transactionId: number }[] = [];
  const listedRanges: { from: Date; to: Date }[] = [];
  let uploads = 0;
  const checkConnected = () => {
    if (options.notConnected) throw new PennylaneNotConnectedError();
  };
  const isReconciled = (invoiceId: number) =>
    (options.reconciledElsewhere ?? []).includes(invoiceId) ||
    matches.some((match) => match.invoiceId === invoiceId);

  const suppliers = {
    list: async () => {
      checkConnected();
      if (options.suppliers instanceof Error) throw options.suppliers;
      return options.suppliers ?? [];
    },
    create: async (_companyId: string, supplier: NewPennylaneSupplier) => {
      checkConnected();
      created.push(supplier);
      return { id: 99, ...supplier };
    },
  } satisfies Record<keyof PennylaneSuppliersService, unknown>;
  const invoices = {
    uploadFile: async () => {
      checkConnected();
      uploads++;
      if (options.uploadError) throw options.uploadError;
      return 10;
    },
    importSupplierInvoice: async (
      _companyId: string,
      invoice: SupplierInvoiceImport,
    ) => {
      checkConnected();
      imports.push(invoice);
      if (options.importError) throw options.importError;
      return 20;
    },
    findInvoiceStatusByIds: async (
      _companyId: string,
      ids: number[],
    ): Promise<PennylaneInvoiceStatus[]> => {
      checkConnected();
      return ids
        .filter((id) => !options.deletedInvoices?.includes(id))
        .map((id) => ({
          id,
          reconciled: isReconciled(id),
          archived: false,
        }));
    },
    matchTransaction: async (
      _companyId: string,
      invoiceId: number,
      transactionId: number,
    ) => {
      matches.push({ invoiceId, transactionId });
    },
  } satisfies Record<keyof PennylaneInvoicesService, unknown>;
  const transactions = {
    listBetween: async (_companyId: string, from: Date, to: Date) => {
      checkConnected();
      listedRanges.push({ from, to });
      if (options.transactionsError) throw options.transactionsError;
      return (options.transactions ?? []).filter(
        (t) => t.date >= from && t.date <= to,
      );
    },
  } satisfies Record<keyof PennylaneTransactionsService, unknown>;

  return {
    suppliers: suppliers as unknown as PennylaneSuppliersService,
    invoices: invoices as unknown as PennylaneInvoicesService,
    transactions: transactions as unknown as PennylaneTransactionsService,
    created,
    imports,
    matches,
    listedRanges,
    uploads: () => uploads,
  };
}
