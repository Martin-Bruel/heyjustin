import type { PennylaneVatRate } from './pennylane-vat-rate.js';

/** The part of the invoice taxed at one VAT rate, amounts in cents. */
export interface SupplierInvoiceLine {
  vatRate: PennylaneVatRate;
  /** VAT included. */
  totalCents: number;
  vatCents: number;
}

/** A supplier invoice to import, amounts in cents of `currency`. */
export interface SupplierInvoiceImport {
  fileAttachmentId: number;
  supplierId: number;
  issuedOn: Date;
  dueOn: Date;
  totalCents: number;
  vatCents: number;
  currency: string;
  /** One per VAT rate, adding up to the totals. */
  lines: SupplierInvoiceLine[];
  /** Our id for this invoice, to find it again in Pennylane. */
  externalReference: string;
}
