/** A bank transaction, amounts in cents of `currency`. */
export interface PennylaneTransaction {
  id: number;
  /** YYYY-MM-DD */
  date: string;
  /** signed: a debit is negative */
  amountCents: number;
  currency: string;
  label: string | null;
  /** what is left to match, unsigned: 0 once matched with invoices */
  outstandingCents: number;
}
