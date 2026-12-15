import { randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import {
  type OnboardingConfig,
  onboardingConfig,
} from '../onboarding.config.js';
import { ConnectionLinkRepository } from '../repositories/connection-link.repository.js';

/** The connection page of apps/web, under WEB_URL. */
export const CONNECTION_PAGE_PATH = '/connexion-pennylane';

/**
 * The links to the page where a company connects Pennylane (decision 034),
 * for tickets, which sends them with the preview of a receipt.
 */
@Injectable()
export class CreateConnectionLinkService {
  constructor(
    private readonly connectionLinkRepository: ConnectionLinkRepository,
    @Inject(onboardingConfig.KEY)
    private readonly onboardingConfig: OnboardingConfig,
  ) {}

  /**
   * A new link for the company, valid until `expiresAt`, once. Its code, 32
   * random bytes, is in the URL's fragment: a browser never sends it to a
   * server, so it is in no access log; the page posts it to the API.
   */
  async create(companyId: string, expiresAt: Date): Promise<string> {
    const code = randomBytes(32).toString('base64url');
    await this.connectionLinkRepository.add({ companyId, code, expiresAt });
    return `${this.onboardingConfig.webUrl}${CONNECTION_PAGE_PATH}#${code}`;
  }
}
