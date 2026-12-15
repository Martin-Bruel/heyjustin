import { randomUUID } from 'node:crypto';
import { Injectable, Optional } from '@nestjs/common';
import { CompanyRepository } from '../../companies/index.js';
import {
  assignLogContext,
  Logger,
  runInChildLogContext,
} from '../../logging/index.js';
import { CreateConnectionLinkService } from '../../onboarding/index.js';
import {
  ReceiptReaderService,
  ReceiptReadingError,
} from '../../receipts/index.js';
import type { User } from '../../users/index.js';
import { AnotherReceiptWaitingError } from '../errors/another-receipt-waiting.error.js';
import { TicketFileNotFoundError } from '../errors/ticket-file-not-found.error.js';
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
 * Before the company connected Pennylane (a trial, decision 034), the
 * receipt is read without its suppliers and the user gets a preview with
 * the link to connect it; once connected, it is read again and goes on as
 * any receipt. One receipt waits at a time per user: another one sent
 * meanwhile is ignored, nothing sent. The link comes from
 * onboarding, imported in saas only; without it (self-hosted), a company
 * without a token cannot connect from the conversation: its receipts fail
 * as not connected, unread.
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
    private readonly companyRepository: CompanyRepository,
    // saas only: TicketsModule imports onboarding in saas only
    @Optional()
    private readonly createConnectionLinkService?: CreateConnectionLinkService,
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

    const isPennylaneConnected = await this.companyRepository.hasPennylaneToken(
      sender.companyId,
    );
    // saas: the receipt waits for the connection; one per user (decision 034)
    const waitsForConnection =
      !isPennylaneConnected && this.createConnectionLinkService !== undefined;
    if (waitsForConnection) {
      const waitingTicket =
        await this.ticketRepository.findAwaitingTicketByCompanyId(
          sender.companyId,
        );
      // another one is being read, or waits with a valid link: this one is
      // ignored, nothing sent (checked before the download; the database
      // holds it for receipts sent at the same time, below)
      if (waitingTicket && waitingTicket.connectionExpiresAt > new Date()) {
        this.logger.log(
          'Receipt ignored, another one waits for the connection',
          TICKET_LOG_EVENTS.messageRejected,
          { reason: 'awaiting_connection' },
        );
        return null;
      }
      // its link expired (or its reading never ended): this receipt replaces it
      if (waitingTicket) {
        await runInChildLogContext({ ticketId: waitingTicket.id }, async () => {
          waitingTicket.fail('TICKET_CONNECTION_EXPIRED');
          await this.ticketRepository.save(waitingTicket);
          await this.ticketReactionService.syncReaction(waitingTicket);
        });
      }
    }

    const ticket = Ticket.create({
      id: randomUUID(),
      companyId: sender.companyId,
      userId: sender.id,
      source: document.source,
      caption: document.caption,
      beforeConnection: waitsForConnection,
    });
    const file = await document.downloadFile();
    try {
      await this.ticketRepository.add(ticket, file);
    } catch (error) {
      // sent at the same time as another one, which took the user's place
      if (error instanceof AnotherReceiptWaitingError) {
        this.logger.log(
          'Receipt ignored, another one waits for the connection',
          TICKET_LOG_EVENTS.messageRejected,
          { reason: 'awaiting_connection' },
        );
        return null;
      }
      throw error;
    }
    assignLogContext({ ticketId: ticket.id });
    this.logger.log('Ticket created', TICKET_LOG_EVENTS.created, {
      status: ticket.status,
      mimeType: file.mimeType,
      sizeBytes: file.data.length,
    });

    await this.processReceipt(ticket, file, isPennylaneConnected);
    return ticket;
  }

  /**
   * Reads again the company's receipt that waited for it to connect
   * Pennylane, now with its suppliers: it gets its recap (decision 034).
   */
  async readAgainAfterConnection(companyId: string): Promise<void> {
    const ticket =
      await this.ticketRepository.findAwaitingTicketByCompanyId(companyId);
    // none (no receipt before the connection, or it ended), or still in its
    // first reading: nothing to read again
    if (ticket?.status !== 'AWAITING_CONNECTION') return;
    // every following log of the flow carries the ticket
    assignLogContext({ ticketId: ticket.id });

    ticket.restartReading();
    // only if still waiting: read again once
    const saved = await this.ticketRepository.saveIfStatus(
      ticket,
      'AWAITING_CONNECTION',
    );
    if (!saved) return;
    const file = await this.ticketRepository.findFile(ticket.id);
    if (!file) throw new TicketFileNotFoundError(ticket.id);
    await this.processReceipt(ticket, file, true);
  }

  /**
   * Reads the receipt of a RECEIVED ticket, then answers the user: the
   * recap (Pennylane connected), the preview with the connection link (not
   * yet), or why it failed; then its reaction.
   */
  private async processReceipt(
    ticket: Ticket,
    file: TicketFile,
    isPennylaneConnected: boolean,
  ): Promise<void> {
    if (!isPennylaneConnected && !this.createConnectionLinkService) {
      // no page to connect from (self-hosted): nothing to read with
      ticket.fail('PENNYLANE_NOT_CONNECTED');
    } else {
      // "is typing…" while the AI reads (seconds)
      const processing = new AbortController();
      await this.ticketNotifierService.showProcessing(
        ticket,
        processing.signal,
      );
      try {
        // logs its own outcome and duration
        const extraction = await this.receiptReaderService.read(
          file,
          ticket.companyId,
          // a hint, e.g. the supplier's name on a blurry photo sent again
          ticket.caption,
        );
        const invoiceDetails = new InvoiceDetails(extraction);
        if (isPennylaneConnected) ticket.recordInvoiceDetails(invoiceDetails);
        else ticket.awaitConnection(invoiceDetails);
      } catch (error) {
        // kept on the ticket and told to the user: the code of a known
        // failure, never the text of an unknown error (an incident, logged
        // as such)
        const isKnownFailure = error instanceof ReceiptReadingError;
        if (!isKnownFailure) {
          this.logger.error(
            'Extraction failed',
            TICKET_LOG_EVENTS.extractionFailed,
            { error },
          );
        }
        ticket.fail(isKnownFailure ? error.code : 'TICKET_READING_UNEXPECTED');
      } finally {
        processing.abort();
      }
    }

    // saved before telling the user: a click on the recap must find the
    // ticket awaiting it
    await this.ticketRepository.save(ticket);
    const { state } = ticket;
    try {
      if (state.status === 'AWAITING_VALIDATION') {
        await this.ticketNotifierService.requestValidation(
          ticket,
          state.invoiceDetails,
        );
      }
      if (
        state.status === 'AWAITING_CONNECTION' &&
        this.createConnectionLinkService
      ) {
        const connectionLink = await this.createConnectionLinkService.create(
          ticket.companyId,
          ticket.connectionExpiresAt,
        );
        await this.ticketNotifierService.sendPreview(
          ticket,
          state.invoiceDetails,
          connectionLink,
        );
      }
    } catch (error) {
      this.logger.failure(
        'Recap not sent',
        TICKET_LOG_EVENTS.recapNotSent,
        error,
      );
      // without a recap (or a preview) the ticket could never be answered
      ticket.fail('TICKET_RECAP_NOT_SENT');
      await this.ticketRepository.save(ticket);
    }
    if (ticket.status === 'FAILED') {
      // a message ends "is typing…" at once, and says why
      await this.ticketNotifierService.reportFailure(ticket);
    }
    await this.ticketReactionService.syncReaction(ticket);
  }
}
