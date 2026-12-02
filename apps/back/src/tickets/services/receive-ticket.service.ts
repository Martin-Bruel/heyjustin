import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { assignLogContext } from '../../logging/index.js';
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

/** Issues kept on the ticket: fixed, no data. */
const READING_FAILED = 'Could not read the receipt';
const RECAP_NOT_SENT = 'Could not send the recap';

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
 * the ticket is marked FAILED and the user gets the issue as a reply, then ❌.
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
      this.logger.log('Message already received, ignored', {
        event: TICKET_LOG_EVENTS.duplicateDelivery,
        ticketId: alreadyReceivedTicket.id,
      });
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
    this.logger.log('Ticket created', {
      event: TICKET_LOG_EVENTS.created,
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
      );
      ticket.recordInvoiceDetails(new InvoiceDetails(extraction));
    } catch (error) {
      // kept on the ticket and told to the user: a known issue, never the
      // text of an unknown error (an incident, logged as such)
      const isKnownFailure = error instanceof ReceiptReadingError;
      if (!isKnownFailure) {
        this.logger.error('Extraction failed', error, {
          event: TICKET_LOG_EVENTS.extractionFailed,
        });
      }
      ticket.fail(isKnownFailure ? error.message : READING_FAILED);
    } finally {
      processing.abort();
    }

    // AWAITING_VALIDATION or FAILED, saved before telling the user: a click
    // on the recap must find the ticket awaiting it
    await this.ticketRepository.save(ticket);
    const { state } = ticket;
    if (state.status === 'AWAITING_VALIDATION') {
      let recapMessageId: string | null = null;
      try {
        recapMessageId = await this.ticketNotifierService.requestValidation(
          ticket,
          state.invoiceDetails,
        );
      } catch (error) {
        this.logger.warn('Recap not sent', {
          event: TICKET_LOG_EVENTS.recapNotSent,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      if (recapMessageId) {
        // saved as soon as known, alone: a click on the recap may have
        // changed the status already. Any flow can then rewrite the recap
        ticket.recordRecapMessage(recapMessageId);
        await this.ticketRepository.saveRecapMessageId(ticket);
      } else {
        // without a recap the ticket could never be answered
        ticket.fail(RECAP_NOT_SENT);
        await this.ticketRepository.save(ticket);
      }
    }
    if (ticket.status === 'FAILED') {
      // a message ends "is typing…" at once, and says why
      await this.ticketNotifierService.reportIssue(ticket);
    }
    await this.ticketReactionService.syncReaction(ticket);

    return ticket;
  }
}
