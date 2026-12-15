import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Logger } from '../../logging/index.js';
import {
  PENNYLANE_CONNECTED,
  PennylaneConnectedEvent,
} from '../../onboarding/index.js';
import { ReceiveTicketService } from '../services/receive-ticket.service.js';
import { TICKET_LOG_EVENTS } from '../ticket-log-events.js';

/**
 * Entry point of tickets for a company that just connected Pennylane
 * (saas, decision 034), as TicketMessageHandler is for a received message:
 * its receipt that waited for the connection goes through the usual
 * reading, then its recap.
 *
 * Runs after the connection page is answered (`async`): the AI takes
 * seconds, and the user hears of the outcome on their channel.
 */
@Injectable()
export class PennylaneConnectedHandler {
  private readonly logger = new Logger(PennylaneConnectedHandler.name);

  constructor(private readonly receiveTicketService: ReceiveTicketService) {}

  @OnEvent(PENNYLANE_CONNECTED, { async: true })
  async handle(event: PennylaneConnectedEvent): Promise<void> {
    try {
      await this.receiveTicketService.readAgainAfterConnection(event.companyId);
    } catch (error) {
      this.logger.error(
        'Waiting receipt not read again',
        TICKET_LOG_EVENTS.readAgainFailed,
        { error },
      );
    }
  }
}
