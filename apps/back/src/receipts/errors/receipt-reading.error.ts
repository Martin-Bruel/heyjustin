/**
 * Reading a receipt failed for a known reason: the receipt is refused or
 * unreadable, the AI failed, or the company's suppliers could not be listed.
 * The message is fixed text, safe to keep and to tell the user; the details
 * are in `cause` (and logged by ReceiptReaderService).
 */
export class ReceiptReadingError extends Error {
  constructor(reason: string, options: { cause: unknown }) {
    super(reason, options);
    this.name = 'ReceiptReadingError';
  }
}
