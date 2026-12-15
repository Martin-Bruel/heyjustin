/**
 * The user already has a receipt waiting for the connection to Pennylane,
 * being read or read (decision 034): the database holds one per user, even
 * for receipts sent at the same time.
 */
export class AnotherReceiptWaitingError extends Error {
  constructor(readonly userId: string) {
    super('Another receipt of the user waits for the connection');
    this.name = 'AnotherReceiptWaitingError';
  }
}
