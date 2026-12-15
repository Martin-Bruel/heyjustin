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
import type { FailureCode } from '../models/ticket-state.js';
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
 * then follows the company's state:
 * - Pennylane connected: reads the receipt (its invoice details, supplier
 *   included) and asks the user to validate them (the recap);
 * - not connected yet (a trial, saas only, decision 034): reads it without
 *   the suppliers and sends a preview with the link to connect; once
 *   connected, it is read again and goes on as above. One receipt waits per
 *   user: another one sent meanwhile is ignored, nothing sent.
 * The user sees "is typing…" while the receipt is read. On failure, the
 * ticket is marked FAILED and the user is told why as a reply, then ❌.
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

  /** Returns the new ticket, or `null` when the message is ignored. */
  async receive(
    sender: User,
    document: IncomingDocument,
  ): Promise<Ticket | null> {
    const alreadyReceivedTicket = await this.ticketRepository.findBySource(
      document.source,
    );
    if (alreadyReceivedTicket) {
      // same message delivered again by the channel; the log carries the
      // ticket created at its first delivery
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
    if (isPennylaneConnected) {
      const { ticket, file } = await this.createTicket(sender, document);
      await this.readAndRequestValidation(ticket, file);
      return ticket;
    }

    // not connected: a trial, saas only (decision 034)
    return this.receiveBeforeConnection(sender, document);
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
    await this.readAndRequestValidation(ticket, file);
  }

  /**
   * Before the company connected Pennylane: its receipt waits for the
   * connection, one per user. Returns `null` when another one already waits.
   */
  private async receiveBeforeConnection(
    sender: User,
    document: IncomingDocument,
  ): Promise<Ticket | null> {
    const waitingTicket =
      await this.ticketRepository.findAwaitingTicketByCompanyId(
        sender.companyId,
      );
    // another one is being read, or waits with a valid link: this one is
    // ignored, nothing sent (checked here to spare the download)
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

    let created: { ticket: Ticket; file: TicketFile };
    try {
      created = await this.createTicket(sender, document, true);
    } catch (error) {
      if (!(error instanceof AnotherReceiptWaitingError)) throw error;
      // sent at the same time as another one, which took the user's place
      // (the database holds one per user)
      this.logger.log(
        'Receipt ignored, another one waits for the connection',
        TICKET_LOG_EVENTS.messageRejected,
        { reason: 'awaiting_connection' },
      );
      return null;
    }
    await this.readAndSendPreview(created.ticket, created.file);
    return created.ticket;
  }

  /** Creates the message's ticket, then stores it with its file. */
  private async createTicket(
    sender: User,
    document: IncomingDocument,
    beforeConnection = false,
  ): Promise<{ ticket: Ticket; file: TicketFile }> {
    const ticket = Ticket.create({
      id: randomUUID(),
      companyId: sender.companyId,
      userId: sender.id,
      source: document.source,
      caption: document.caption,
      beforeConnection,
    });
    const file = await document.downloadFile();
    await this.ticketRepository.add(ticket, file);
    // every following log of the flow carries the ticket
    assignLogContext({ ticketId: ticket.id });
    this.logger.log('Ticket created', TICKET_LOG_EVENTS.created, {
      status: ticket.status,
      mimeType: file.mimeType,
      sizeBytes: file.data.length,
    });
    return { ticket, file };
  }

  /**
   * Pennylane connected: reads the receipt with the company's suppliers,
   * then asks the user to validate it (the recap).
   */
  private async readAndRequestValidation(
    ticket: Ticket,
    file: TicketFile,
  ): Promise<void> {
    let invoiceDetails: InvoiceDetails;
    try {
      invoiceDetails = await this.readReceipt(ticket, file);
    } catch (error) {
      return this.failReading(ticket, error);
    }
    ticket.recordInvoiceDetails(invoiceDetails);
    // saved before the recap: a click on it must find the ticket awaiting it
    await this.ticketRepository.save(ticket);

    try {
      await this.ticketNotifierService.requestValidation(
        ticket,
        invoiceDetails,
      );
    } catch (error) {
      this.logger.failure(
        'Recap not sent',
        TICKET_LOG_EVENTS.recapNotSent,
        error,
      );
      // without the recap the ticket could never be validated
      return this.failTicket(ticket, 'TICKET_RECAP_NOT_SENT');
    }
    await this.ticketReactionService.syncReaction(ticket);
  }

  /**
   * Not connected yet: reads the receipt without the company's suppliers,
   * then sends the preview with the link to connect Pennylane.
   */
  private async readAndSendPreview(
    ticket: Ticket,
    file: TicketFile,
  ): Promise<void> {
    let invoiceDetails: InvoiceDetails;
    try {
      invoiceDetails = await this.readReceipt(ticket, file);
    } catch (error) {
      return this.failReading(ticket, error);
    }
    ticket.awaitConnection(invoiceDetails);
    // saved before the preview: the connection must find the ticket awaiting it
    await this.ticketRepository.save(ticket);

    // saas only: the only self-hosted company gets its token at startup
    // (DefaultCompanyService), so it never waits for a connection
    if (!this.createConnectionLinkService) {
      throw new Error('A self-hosted company without a Pennylane token');
    }
    try {
      const connectionLink = await this.createConnectionLinkService.create(
        ticket.companyId,
        ticket.connectionExpiresAt,
      );
      await this.ticketNotifierService.sendPreview(
        ticket,
        invoiceDetails,
        connectionLink,
      );
    } catch (error) {
      this.logger.failure(
        'Preview not sent',
        TICKET_LOG_EVENTS.recapNotSent,
        error,
      );
      // without the preview the user could never connect from it
      return this.failTicket(ticket, 'TICKET_RECAP_NOT_SENT');
    }
    await this.ticketReactionService.syncReaction(ticket);
  }

  /** Reads the receipt while the user sees "is typing…" (seconds). */
  private async readReceipt(
    ticket: Ticket,
    file: TicketFile,
  ): Promise<InvoiceDetails> {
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
      return new InvoiceDetails(extraction);
    } finally {
      processing.abort();
    }
  }

  /**
   * The receipt could not be read: the ticket fails with the code of a known
   * failure, never the text of an unknown error (an incident, logged as such).
   */
  private async failReading(ticket: Ticket, error: unknown): Promise<void> {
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
    await this.failTicket(
      ticket,
      isKnownFailure ? error.code : 'TICKET_READING_UNEXPECTED',
    );
  }

  /** Marks the ticket FAILED, tells the user why as a reply, then ❌. */
  private async failTicket(
    ticket: Ticket,
    failureCode: FailureCode,
  ): Promise<void> {
    ticket.fail(failureCode);
    await this.ticketRepository.save(ticket);
    // a message ends "is typing…" at once, and says why
    await this.ticketNotifierService.reportFailure(ticket);
    await this.ticketReactionService.syncReaction(ticket);
  }
}
