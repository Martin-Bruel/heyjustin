/**
 * The supplier the invoice goes to: as Pennylane has it when the company
 * has it already, otherwise as read on the receipt (decided once, at the
 * reading: decision 012).
 */
export interface ExtractedSupplier {
  /** Its id in Pennylane; `null`: a new supplier, created at the import. */
  readonly pennylaneId: number | null;
  readonly name: string;
  /** Intra-EU VAT number, normalized (`FR12345678901`). */
  readonly vatNumber: string | null;
  /** French SIREN, 9 digits. */
  readonly registrationNumber: string | null;
}

/**
 * What the reading of a receipt gives, every rule checked (toExtraction).
 * Amounts in cents, VAT included in the total. A result, not a record: the
 * caller keeps it as its own data (tickets: InvoiceDetails, decision 019).
 */
export interface Extraction {
  readonly supplier: ExtractedSupplier;
  readonly issuedOn: Date;
  /** When it is to be paid: the issue date for a receipt paid at once. */
  readonly dueOn: Date;
  /** VAT included. */
  readonly totalCents: number;
  readonly vatCents: number;
  /** 2000 = 20%, 550 = 5.5%. */
  readonly vatRateBasisPoints: number | null;
  readonly currency: string;
}
