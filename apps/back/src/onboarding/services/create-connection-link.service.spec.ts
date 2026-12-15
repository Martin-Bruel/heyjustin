import type { ConnectionLinkRepository } from '../repositories/connection-link.repository.js';
import { CreateConnectionLinkService } from './create-connection-link.service.js';

/** The database is the edge: the links stored, by their code. */
function setup() {
  const links: { companyId: string; code: string; expiresAt: Date }[] = [];
  const repository = {
    add: async (link: (typeof links)[number]) => {
      links.push(link);
    },
  } as unknown as ConnectionLinkRepository;
  const service = new CreateConnectionLinkService(repository, {
    webUrl: 'https://heyjustin.test',
  });
  return { service, links };
}

const expiresAt = new Date('2026-12-16T10:00:00Z');

describe('CreateConnectionLinkService', () => {
  it('stores a link for the company, its code in the URL fragment', async () => {
    const { service, links } = setup();

    const link = await service.create('c1', expiresAt);

    expect(links).toEqual([
      { companyId: 'c1', code: expect.any(String), expiresAt },
    ]);
    // 32 random bytes, base64url: never sent to a server by a browser
    expect(links[0].code).toMatch(/^[\w-]{43}$/);
    expect(link).toBe(
      `https://heyjustin.test/connexion-pennylane#${links[0].code}`,
    );
  });

  it('gives a new code each time', async () => {
    const { service, links } = setup();

    await service.create('c1', expiresAt);
    await service.create('c1', expiresAt);

    expect(links[0].code).not.toBe(links[1].code);
  });
});
