import type { CompanyRepository } from '../../companies/index.js';
import { Logger } from '../../logging/index.js';
import {
  type PennylaneAccountInfo,
  PennylaneAccountService,
  PennylaneUnauthorizedError,
  PennylaneUnavailableError,
} from '../../pennylane/index.js';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import { ConnectionLinkExpiredError } from '../errors/connection-link-expired.error.js';
import { PennylaneTokenRefusedError } from '../errors/pennylane-token-refused.error.js';
import type { ConnectionLinkRepository } from '../repositories/connection-link.repository.js';
import { ConnectPennylaneService } from './connect-pennylane.service.js';

const ALL_SCOPES = [
  'suppliers:all',
  'file_attachments:all',
  'supplier_invoices:all',
  'transactions:readonly',
];

const acme: PennylaneAccountInfo = {
  companyId: 7,
  companyName: 'Acme SAS',
  scopes: ALL_SCOPES,
};

/**
 * The edges: the database (links, companies), Pennylane (what the token
 * gives access to), and tickets (reading the waiting receipt again).
 */
function setup(
  options: {
    /** what Pennylane answers for the token, or the error it throws */
    account?: PennylaneAccountInfo | Error;
    linkExpired?: boolean;
  } = {},
) {
  const link = {
    id: 'l1',
    companyId: 'c1',
    expiresAt: new Date(
      Date.now() + (options.linkExpired ? -1 : 1) * 3_600_000,
    ),
    usedAt: null as Date | null,
  };
  const usedLinkIds: string[] = [];
  const linkRepository = {
    findConnectionLinkByCode: async (code: string) =>
      code === 'the-code' ? { ...link } : null,
    markUsed: async (linkId: string, at: Date) => {
      usedLinkIds.push(linkId);
      link.usedAt = at;
    },
  } as unknown as ConnectionLinkRepository;
  const checkedTokens: string[] = [];
  const accountService = {
    whoAmI: async (token: string) => {
      checkedTokens.push(token);
      const account = options.account ?? acme;
      if (account instanceof Error) throw account;
      return account;
    },
  } as unknown as PennylaneAccountService;
  const connections: unknown[] = [];
  const companies = {
    saveConnection: async (companyId: string, connection: unknown) => {
      connections.push({ companyId, connection });
    },
  } as unknown as CompanyRepository;
  /** the events announced, with their payload */
  const announced: unknown[][] = [];
  const eventEmitter = {
    emit: (...event: unknown[]) => {
      announced.push(event);
      return true;
    },
  } as unknown as EventEmitter2;

  const service = new ConnectPennylaneService(
    linkRepository,
    accountService,
    companies,
    eventEmitter,
  );
  return { service, usedLinkIds, checkedTokens, connections, announced };
}

describe('ConnectPennylaneService', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('saves the checked token and the Pennylane name, uses the link, then reads the waiting receipt again', async () => {
    const { service, usedLinkIds, checkedTokens, connections, announced } =
      setup();

    await service.connect('the-code', 'a-token');

    expect(checkedTokens).toEqual(['a-token']);
    expect(connections).toEqual([
      {
        companyId: 'c1',
        connection: { pennylaneToken: 'a-token', name: 'Acme SAS' },
      },
    ]);
    expect(usedLinkIds).toEqual(['l1']);
    expect(announced).toEqual([
      ['onboarding.pennylane_connected', { companyId: 'c1' }],
    ]);
  });

  it('refuses a link used, expired or unknown, without checking the token', async () => {
    const { service, checkedTokens, connections } = setup({
      linkExpired: true,
    });

    await expect(service.connect('the-code', 'a-token')).rejects.toThrow(
      ConnectionLinkExpiredError,
    );
    await expect(service.getConnectionLink('the-code')).rejects.toThrow(
      ConnectionLinkExpiredError,
    );
    expect(checkedTokens).toEqual([]);
    expect(connections).toEqual([]);
  });

  it('accepts a link once', async () => {
    const { service } = setup();
    await service.getConnectionLink('the-code');

    await service.connect('the-code', 'a-token');

    await expect(service.getConnectionLink('the-code')).rejects.toThrow(
      ConnectionLinkExpiredError,
    );
  });

  it('refuses an invalid token, the link still usable', async () => {
    const { service, connections, usedLinkIds } = setup({
      account: new PennylaneUnauthorizedError(),
    });

    const refusal = await service
      .connect('the-code', 'a-wrong-token')
      .catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(PennylaneTokenRefusedError);
    expect(refusal).toMatchObject({ reason: 'invalid_token' });
    expect(connections).toEqual([]);
    expect(usedLinkIds).toEqual([]);
  });

  it('refuses a token without every scope, naming the missing ones', async () => {
    const { service, connections } = setup({
      account: { ...acme, scopes: ['suppliers:all', 'transactions:all'] },
    });

    await expect(service.connect('the-code', 'a-token')).rejects.toMatchObject({
      reason: 'missing_scopes',
      missingScopes: ['file_attachments:all', 'supplier_invoices:all'],
    });
    expect(connections).toEqual([]);
  });

  it('accepts a token when Pennylane does not list its scopes', async () => {
    const { service, connections } = setup({
      account: { ...acme, scopes: null },
    });

    await service.connect('the-code', 'a-token');

    expect(connections).toHaveLength(1);
  });

  it('stores nothing when Pennylane does not answer', async () => {
    const pennylaneDown = new PennylaneUnavailableError();
    const { service, connections, usedLinkIds } = setup({
      account: pennylaneDown,
    });

    await expect(service.connect('the-code', 'a-token')).rejects.toBe(
      pennylaneDown,
    );
    expect(connections).toEqual([]);
    expect(usedLinkIds).toEqual([]);
  });

  it('logs each refusal once, as a failure, in the flow of the request', async () => {
    const pennylaneDown = new PennylaneUnavailableError();
    const { service } = setup({ account: pennylaneDown });

    await service.getConnectionLink('an-unknown-code').catch(() => {});
    await service.connect('the-code', 'a-token').catch(() => {});

    expect(Logger.prototype.warn).toHaveBeenCalledTimes(2);
    expect(Logger.prototype.warn).toHaveBeenCalledWith(
      'Connection refused',
      'onboarding.connection.refused',
      { error: expect.any(ConnectionLinkExpiredError) },
    );
    expect(Logger.prototype.warn).toHaveBeenCalledWith(
      'Connection refused',
      'onboarding.connection.refused',
      { error: pennylaneDown },
    );
  });

  it('leaves an unknown error to Nest, unlogged here', async () => {
    const incident = new Error('socket hang up');
    const error = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    const { service } = setup({ account: incident });

    await expect(service.connect('the-code', 'a-token')).rejects.toBe(incident);
    expect(Logger.prototype.warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });
});
