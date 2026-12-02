/** The invoice of a ticket in Pennylane, once imported. */
export class PennylaneInfo {
  constructor(
    readonly supplierId: number,
    readonly invoiceId: number,
    /** when it was imported: the bank match is awaited from then on */
    readonly importedAt: Date,
  ) {}
}
