/** Public API of the receipts module: other modules import from here only. */
export {
  RECEIPT_READING_ERROR_CODES,
  ReceiptReadingError,
  type ReceiptReadingErrorCode,
} from './errors/receipt-reading.error.js';
export type { ExtractedSupplier, Extraction } from './models/extraction.js';
export { ReceiptsModule } from './receipts.module.js';
export { ReceiptReaderService } from './services/receipt-reader.service.js';
