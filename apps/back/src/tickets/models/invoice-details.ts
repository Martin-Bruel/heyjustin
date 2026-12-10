import { InvalidInvoiceDetailsError } from '../errors/invalid-invoice-details.error.js';

/** 100% in basis points. */
const MAX_VAT_RATE = 10_000;

/**
 * The supplier the invoice goes to: as Pennylane has it when the company
 * has it already, otherwise as read on the receipt (decided once, at the
 * reading: decision 012).
 */
export interface InvoiceSupplier {
  /** Its id in Pennylane; `null`: a new supplier, created at the import. */
  pennylaneId: number | null;
  name: string;
  /** Intra-EU VAT number, normalized (`FR12345678901`). */
  vatNumber: string | null;
  /** French SIREN, 9 digits. */
  registrationNumber: string | null;
}

/** The part of the invoice taxed at one VAT rate. */
export interface InvoiceVatLine {
  /** 2000 = 20%, 550 = 5.5%. */
  rateBasisPoints: number;
  /** Before VAT. */
  netCents: number;
  vatCents: number;
}

export interface InvoiceDetailsProps {
  supplier: InvoiceSupplier;
  issuedOn: Date;
  /** When it is to be paid: the issue date for a receipt paid at once. */
  dueOn: Date;
  /** VAT included. */
  totalCents: number;
  vatCents: number;
  /** One line per VAT rate, adding up to the totals. */
  vatLines: readonly InvoiceVatLine[];
  currency: string;
}

/**
 * What the ticket's supplier invoice is made of: recapped to the user,
 * imported into Pennylane, matched with a bank transaction. Recorded once,
 * from the reading of the receipt (decision 019). Amounts are in cents, VAT
 * included in the total. Its invariants are a safety net: the reading
 * refuses such receipts first, an InvalidInvoiceDetailsError is a bug.
 */
export class InvoiceDetails {
  readonly supplier: InvoiceSupplier;
  readonly issuedOn: Date;
  readonly dueOn: Date;
  readonly totalCents: number;
  readonly vatCents: number;
  readonly vatLines: readonly InvoiceVatLine[];
  readonly currency: string;

  constructor(props: InvoiceDetailsProps) {
    const { issuedOn, dueOn, totalCents, vatCents, vatLines } = props;
    if (dueOn.getTime() < issuedOn.getTime()) {
      throw new InvalidInvoiceDetailsError(
        'due date must not be before the issue date',
      );
    }
    if (totalCents < 0) {
      throw new InvalidInvoiceDetailsError('total must not be negative');
    }
    if (vatCents < 0) {
      throw new InvalidInvoiceDetailsError('VAT must not be negative');
    }
    if (vatCents > totalCents) {
      throw new InvalidInvoiceDetailsError('VAT must not exceed the total');
    }
    if (vatLines.length === 0) {
      throw new InvalidInvoiceDetailsError('at least one VAT line is needed');
    }
    for (const line of vatLines) {
      if (
        !Number.isInteger(line.rateBasisPoints) ||
        line.rateBasisPoints < 0 ||
        line.rateBasisPoints > MAX_VAT_RATE
      ) {
        throw new InvalidInvoiceDetailsError(
          'VAT rate must be between 0 and 100%',
        );
      }
      if (line.netCents < 0 || line.vatCents < 0) {
        throw new InvalidInvoiceDetailsError(
          'VAT line amounts must not be negative',
        );
      }
    }
    const linesVatCents = vatLines.reduce(
      (sum, line) => sum + line.vatCents,
      0,
    );
    const linesNetCents = vatLines.reduce(
      (sum, line) => sum + line.netCents,
      0,
    );
    if (linesVatCents !== vatCents || linesNetCents !== totalCents - vatCents) {
      throw new InvalidInvoiceDetailsError(
        'VAT lines must add up to the totals',
      );
    }
    this.supplier = props.supplier;
    this.issuedOn = issuedOn;
    this.dueOn = dueOn;
    this.totalCents = totalCents;
    this.vatCents = vatCents;
    this.vatLines = vatLines;
    this.currency = props.currency;
  }
}
