import { Module } from '@nestjs/common';
import { AiModule } from '../ai/index.js';
import { PennylaneModule } from '../pennylane/index.js';
import { ReceiptReaderService } from './services/receipt-reader.service.js';

/**
 * Receipts: what a receipt is and how it is read (schema, prompt, the rules
 * deciding what is accepted, the company's supplier it comes from). Gives an
 * Extraction, a result: tickets keeps it as its own InvoiceDetails, with the
 * lifecycle and the persistence (decision 019). Stateless.
 *
 * Imports ai (the reading) and pennylane (the company's suppliers); never
 * tickets (it takes any document, e.g. a TicketFile).
 */
@Module({
  imports: [AiModule, PennylaneModule],
  providers: [ReceiptReaderService],
  exports: [ReceiptReaderService],
})
export class ReceiptsModule {}
