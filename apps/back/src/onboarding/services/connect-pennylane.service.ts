import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { CompanyRepository } from '../../companies/index.js';
import { assignLogContext, Logger } from '../../logging/index.js';
import {
  type PennylaneAccountInfo,
  PennylaneAccountService,
  PennylaneError,
  PennylaneUnauthorizedError,
} from '../../pennylane/index.js';
import { ConnectionLinkExpiredError } from '../errors/connection-link-expired.error.js';
import { PennylaneTokenRefusedError } from '../errors/pennylane-token-refused.error.js';
import {
  PENNYLANE_CONNECTED,
  PennylaneConnectedEvent,
} from '../events/pennylane-connected.event.js';
import type { ConnectionLink } from '../models/connection-link.js';
import { ONBOARDING_LOG_EVENTS } from '../onboarding-log-events.js';
import { ConnectionLinkRepository } from '../repositories/connection-link.repository.js';

/**
 * What the connection page asks (decision 034): whether its link is still
 * usable, then the company's Pennylane token, checked before it is stored.
 */
@Injectable()
export class ConnectPennylaneService {
  private readonly logger = new Logger(ConnectPennylaneService.name);

  constructor(
    private readonly connectionLinkRepository: ConnectionLinkRepository,
    private readonly pennylaneAccountService: PennylaneAccountService,
    private readonly companyRepository: CompanyRepository,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /**
   * The link of the code, if it can still connect its company. Throws a
   * ConnectionLinkExpiredError when it is used, expired or unknown.
   */
  async getConnectionLink(code: string): Promise<ConnectionLink> {
    const link =
      await this.connectionLinkRepository.findConnectionLinkByCode(code);
    // a link connects once, until it expires (23 hours after its receipt)
    const isUsable =
      link !== null && link.usedAt === null && link.expiresAt > new Date();
    if (isUsable) return link;

    const expired = new ConnectionLinkExpiredError();
    // logged here, in the request's log flow: PennylaneConnectionFilter,
    // which answers it, runs outside
    this.logger.failure(
      'Connection refused',
      ONBOARDING_LOG_EVENTS.connectionRefused,
      expired,
    );
    throw expired;
  }

  /**
   * Connects the link's company with `token`, then announces it
   * (PENNYLANE_CONNECTED): tickets reads its waiting receipt again, after
   * the page is answered (the AI takes seconds) and tells the user.
   * Throws a ConnectionLinkExpiredError, a PennylaneTokenRefusedError, or a
   * PennylaneError (Pennylane down: nothing stored, the link still usable).
   */
  async connect(code: string, token: string): Promise<void> {
    const link = await this.getConnectionLink(code);
    // every following log of the flow carries the company
    assignLogContext({ companyId: link.companyId });

    // the token checked before it is stored (decision 011): a refused one
    // leaves the link usable, to paste another
    let account: PennylaneAccountInfo;
    try {
      account = await this.pennylaneAccountService.whoAmI(token);
      const missingScopes = PennylaneAccountService.missingScopes(account);
      // `null`: Pennylane does not list them, the import will tell
      if (missingScopes && missingScopes.length > 0) {
        throw new PennylaneTokenRefusedError('missing_scopes', missingScopes);
      }
    } catch (error) {
      // what the page shows, Pennylane down included: logged here, as the link
      if (
        error instanceof PennylaneTokenRefusedError ||
        error instanceof PennylaneError
      ) {
        this.logger.failure(
          'Connection refused',
          ONBOARDING_LOG_EVENTS.connectionRefused,
          error,
        );
      }
      // Pennylane refuses the token itself: the page asks for another one
      if (error instanceof PennylaneUnauthorizedError) {
        throw new PennylaneTokenRefusedError('invalid_token');
      }
      throw error;
    }

    await this.companyRepository.saveConnection(link.companyId, {
      pennylaneToken: token,
      name: account.companyName,
    });
    await this.connectionLinkRepository.markUsed(link.id, new Date());
    this.logger.log(
      'Pennylane connected',
      ONBOARDING_LOG_EVENTS.pennylaneConnected,
    );

    this.eventEmitter.emit(
      PENNYLANE_CONNECTED,
      new PennylaneConnectedEvent(link.companyId),
    );
  }
}
