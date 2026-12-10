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
 * The part of the invoice taxed at one VAT rate. The lines of an
 * extraction add up to its totals.
 */
export interface ExtractedVatLine {
  /** 2000 = 20%, 550 = 5.5%: a French rate (decision 016). */
  readonly rateBasisPoints: number;
  /** Before VAT. */
  readonly netCents: number;
  readonly vatCents: number;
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
  /** One line per VAT rate, at least one, adding up to the totals. */
  readonly vatLines: readonly ExtractedVatLine[];
  readonly currency: string;
}
