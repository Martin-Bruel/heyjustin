import { Logger } from '../../logging/index.js';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { CompanyRepository } from '../../companies/index.js';
import {
  type IncomingMessage,
  MessagingGateway,
} from '../../messaging/index.js';
import { type User, UserMessagesService } from '../../users/index.js';
import { SourceMessage } from '../models/source-message.js';
import { TicketFile } from '../models/ticket-file.js';
import { ReceiveTicketService } from '../services/receive-ticket.service.js';
import { SendSummaryService } from '../services/send-summary.service.js';
import { TicketNotifierService } from '../services/ticket-notifier.service.js';
import { isSummaryCommand } from '../messages/summary.message.js';
import { TICKET_LOG_EVENTS } from '../ticket-log-events.js';

/**
 * What the AI reads and Pennylane accepts as an attachment (Pennylane also
 * takes TIFF and BMP, which the AI does not read).
 */
const SUPPORTED_RECEIPT_TYPES: ReadonlySet<string> = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
]);

/**
 * Entry point of tickets for messages, the same for every channel: turns a
 * message with a receipt attached into an IncomingDocument, and the summary
 * command (`summary`, in any language) into a summary. Not a Nest @Controller: it receives events, not
 * HTTP requests.
 *
 * The summary is only for a company connected to Pennylane: before that (a
 * trial, decision 033), the command is ignored like any other text, so a
 * stranger gets nothing more than the welcome.
 *
 * Subscribes through UserMessagesService: only registered users get here,
 * with their sender already identified.
 *
 * Fails fast (decision 004): one file per message, of a supported type.
 * A message with several files, whatever their types (possible on Discord,
 * not on WhatsApp), is not processed: the user is asked right away to send
 * one receipt per message. A file of another type (HEIC, WebP, a text…) is
 * refused before the AI reads it.
 */
@Injectable()
export class TicketMessageHandler implements OnModuleInit {
  private readonly logger = new Logger(TicketMessageHandler.name);

  constructor(
    private readonly userMessagesService: UserMessagesService,
    private readonly messagingGateway: MessagingGateway,
    private readonly receiveTicketService: ReceiveTicketService,
    private readonly sendSummaryService: SendSummaryService,
    private readonly ticketNotifierService: TicketNotifierService,
    private readonly companyRepository: CompanyRepository,
  ) {}

  onModuleInit() {
    this.userMessagesService.onUserMessage((message, sender) =>
      this.handle(message, sender),
    );
  }

  async handle(message: IncomingMessage, sender: User): Promise<void> {
    const sourceMessage = new SourceMessage(message.channel, message.messageId);

    if (message.attachments.length === 0) {
      const isSummaryAsked = isSummaryCommand(message.text);
      if (
        isSummaryAsked &&
        (await this.companyRepository.hasPennylaneToken(sender.companyId))
      ) {
        await this.sendSummaryService.send(sender, sourceMessage);
        return;
      }
      // any other text (not a receipt), or a summary before Pennylane is
      // connected (nothing imported to tell)
      this.logger.debug(
        'Message without file ignored',
        TICKET_LOG_EVENTS.messageIgnored,
        {
          reason: isSummaryAsked ? 'pennylane_not_connected' : 'not_a_receipt',
        },
      );
      return;
    }

    // fail fast: one file per message, whatever its type
    if (message.attachments.length > 1) {
      this.logger.log(
        'Message with several files rejected',
        TICKET_LOG_EVENTS.messageRejected,
        {
          reason: 'several_files',
          fileCount: message.attachments.length,
        },
      );
      await this.ticketNotifierService.askOneReceiptPerMessage(
        sourceMessage,
        sender,
        message.attachments.length,
      );
      return;
    }

    const [attachment] = message.attachments;
    const { contentType } = attachment;
    if (!contentType || !SUPPORTED_RECEIPT_TYPES.has(contentType)) {
      this.logger.log(
        'File in an unsupported format rejected',
        TICKET_LOG_EVENTS.messageRejected,
        {
          reason: 'unsupported_file',
          mimeType: contentType,
        },
      );
      await this.ticketNotifierService.askSupportedFile(sourceMessage, sender);
      return;
    }

    await this.receiveTicketService.receive(sender, {
      source: sourceMessage,
      caption: message.text,
      downloadFile: async () =>
        new TicketFile(
          contentType,
          attachment.filename,
          await this.messagingGateway.download(message.channel, attachment),
        ),
    });
  }
}
