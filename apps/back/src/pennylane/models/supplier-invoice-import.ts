import type { PennylaneVatRate } from './pennylane-vat-rate.js';

/** A supplier invoice to import, amounts in cents of `currency`. */
export interface SupplierInvoiceImport {
  fileAttachmentId: number;
  supplierId: number;
  issuedOn: Date;
  dueOn: Date;
  totalCents: number;
  vatCents: number;
  currency: string;
  vatRate: PennylaneVatRate;
  /** Our id for this invoice, to find it again in Pennylane. */
  externalReference: string;
}
