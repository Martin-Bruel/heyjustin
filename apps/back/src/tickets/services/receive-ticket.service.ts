import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { assignLogContext, Logger } from '../../logging/index.js';
import {
  ReceiptReaderService,
  ReceiptReadingError,
} from '../../receipts/index.js';
import type { User } from '../../users/index.js';
import { InvoiceDetails } from '../models/invoice-details.js';
import type { SourceMessage } from '../models/source-message.js';
import { Ticket } from '../models/ticket.js';
import type { TicketFile } from '../models/ticket-file.js';
import { TicketRepository } from '../repositories/ticket.repository.js';
import { TICKET_LOG_EVENTS } from '../ticket-log-events.js';
import { TicketNotifierService } from './ticket-notifier.service.js';
import { TicketReactionService } from './ticket-reaction.service.js';

/**
 * A receipt received on a messaging channel. Its file is downloaded only
 * once the message is known to be new (a channel may deliver it twice).
 */
export type IncomingDocument = {
  source: SourceMessage;
  caption: string | null;
  downloadFile: () => Promise<TicketFile>;
};

/**
 * Entry point of the ticket flow: turns a received document into a ticket,
 * reads the receipt (its invoice details, supplier included), then asks the
 * user to validate them. The user sees "is typing…" meanwhile. On failure,
 * the ticket is marked FAILED and the user is told why as a reply, then ❌.
 *
 * The sender is already identified (unknown senders never reach tickets).
 * Runs the whole flow (including the AI call) before returning: callers must
 * not make the channel wait for it (e.g. acknowledge a webhook first).
 */
@Injectable()
export class ReceiveTicketService {
  private readonly logger = new Logger(ReceiveTicketService.name);

  constructor(
    private readonly ticketRepository: TicketRepository,
    private readonly receiptReaderService: ReceiptReaderService,
    private readonly ticketNotifierService: TicketNotifierService,
    private readonly ticketReactionService: TicketReactionService,
  ) {}

  /** Returns the new ticket, or `null` when the message was already received. */
  async receive(
    sender: User,
    document: IncomingDocument,
  ): Promise<Ticket | null> {
    const alreadyReceivedTicket = await this.ticketRepository.findBySource(
      document.source,
    );
    if (alreadyReceivedTicket) {
      // same message delivered again by the channel
      // the message's ticket, created at its first delivery
      assignLogContext({ ticketId: alreadyReceivedTicket.id });
      this.logger.log(
        'Message already received, ignored',
        TICKET_LOG_EVENTS.duplicateDelivery,
      );
      return null;
    }

    const ticket = Ticket.create({
      id: randomUUID(),
      companyId: sender.companyId,
      userId: sender.id,
      source: document.source,
      caption: document.caption,
    });
    const file = await document.downloadFile();
    await this.ticketRepository.add(ticket, file);
    assignLogContext({ ticketId: ticket.id });
    this.logger.log('Ticket created', TICKET_LOG_EVENTS.created, {
      status: ticket.status,
      mimeType: file.mimeType,
      sizeBytes: file.data.length,
    });

    // "is typing…" while the AI reads (seconds)
    const processing = new AbortController();
    await this.ticketNotifierService.showProcessing(ticket, processing.signal);
    try {
      // logs its own outcome and duration
      const extraction = await this.receiptReaderService.read(
        file,
        ticket.companyId,
        // a hint, e.g. the supplier's name on a blurry photo sent again
        ticket.caption,
      );
      ticket.recordInvoiceDetails(new InvoiceDetails(extraction));
    } catch (error) {
      // kept on the ticket and told to the user: the code of a known
      // failure, never the text of an unknown error (an incident, logged as
      // such)
      const isKnownFailure = error instanceof ReceiptReadingError;
      if (!isKnownFailure) {
        this.logger.error(
          'Extraction failed',
          TICKET_LOG_EVENTS.extractionFailed,
          {
            error,
          },
        );
      }
      ticket.fail(isKnownFailure ? error.code : 'TICKET_READING_UNEXPECTED');
    } finally {
      processing.abort();
    }

    // AWAITING_VALIDATION or FAILED, saved before telling the user: a click
    // on the recap must find the ticket awaiting it
    await this.ticketRepository.save(ticket);
    const { state } = ticket;
    if (state.status === 'AWAITING_VALIDATION') {
      try {
        await this.ticketNotifierService.requestValidation(
          ticket,
          state.invoiceDetails,
        );
      } catch (error) {
        this.logger.failure(
          'Recap not sent',
          TICKET_LOG_EVENTS.recapNotSent,
          error,
        );
        // without a recap the ticket could never be answered
        ticket.fail('TICKET_RECAP_NOT_SENT');
        await this.ticketRepository.save(ticket);
      }
    }
    if (ticket.status === 'FAILED') {
      // a message ends "is typing…" at once, and says why
      await this.ticketNotifierService.reportFailure(ticket);
    }
    await this.ticketReactionService.syncReaction(ticket);

    return ticket;
  }
}
