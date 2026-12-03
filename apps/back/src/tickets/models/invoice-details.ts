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

export interface InvoiceDetailsProps {
  supplier: InvoiceSupplier;
  issuedOn: Date;
  /** When it is to be paid: the issue date for a receipt paid at once. */
  dueOn: Date;
  /** VAT included. */
  totalCents: number;
  vatCents: number;
  /** 2000 = 20%, 550 = 5.5%; `null` when the receipt prints none. */
  vatRateBasisPoints: number | null;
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
  readonly vatRateBasisPoints: number | null;
  readonly currency: string;

  constructor(props: InvoiceDetailsProps) {
    const { issuedOn, dueOn, totalCents, vatCents, vatRateBasisPoints } = props;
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
    if (
      vatRateBasisPoints !== null &&
      !(
        Number.isInteger(vatRateBasisPoints) &&
        vatRateBasisPoints >= 0 &&
        vatRateBasisPoints <= MAX_VAT_RATE
      )
    ) {
      throw new InvalidInvoiceDetailsError(
        'VAT rate must be between 0 and 100%',
      );
    }
    this.supplier = props.supplier;
    this.issuedOn = issuedOn;
    this.dueOn = dueOn;
    this.totalCents = totalCents;
    this.vatCents = vatCents;
    this.vatRateBasisPoints = vatRateBasisPoints;
    this.currency = props.currency;
  }
}
