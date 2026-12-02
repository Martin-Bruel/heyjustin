/** What a company's token gives access to in Pennylane. */
export interface PennylaneAccountInfo {
  companyId: number;
  companyName: string;
  /** e.g. supplier_invoices:all; `null` when Pennylane does not list them */
  scopes: string[] | null;
}
