/** The state of an invoice in Pennylane, for the bank matching. */
export interface PennylaneInvoiceStatus {
  id: number;
  /** matched with bank transactions (by anyone) */
  reconciled: boolean;
  /** archived in Pennylane: out of our hands */
  archived: boolean;
}
