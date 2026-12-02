/**
 * A ticket's VAT rate has no Pennylane code: a bug, the reading refuses
 * rates that are not French (decision 016).
 */
export class UnsupportedPennylaneVatRateError extends Error {
  constructor(
    readonly ticketId: string,
    readonly vatRateBasisPoints: number | null,
  ) {
    super(
      `Ticket ${ticketId} has a VAT rate with no Pennylane code: ${vatRateBasisPoints} basis points`,
    );
    this.name = 'UnsupportedPennylaneVatRateError';
  }
}
