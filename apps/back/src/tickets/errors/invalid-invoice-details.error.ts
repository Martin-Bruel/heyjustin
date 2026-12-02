/** Invoice details breaking an invariant: a bug, the reading refuses them first. */
export class InvalidInvoiceDetailsError extends Error {
  constructor(message: string) {
    super(`Invalid invoice details: ${message}`);
    this.name = 'InvalidInvoiceDetailsError';
  }
}
