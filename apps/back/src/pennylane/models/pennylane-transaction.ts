/** A bank transaction, amounts in cents of `currency`. */
export interface PennylaneTransaction {
  id: number;
  /** a calendar day, at UTC midnight */
  date: Date;
  /** signed: a debit is negative */
  amountCents: number;
  currency: string;
  label: string | null;
  /** what is left to match, unsigned: 0 once matched with invoices */
  outstandingCents: number;
}
