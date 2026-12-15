/** The users database, faked by a list of users. */
import type { Channel } from '../../src/messaging/index.js';
import type { User, UserRepository } from '../../src/users/index.js';

export function fakeUsers(
  /** registered users; createWithCompany adds to it */
  users: User[],
  /** when each user last got a summary, by user id */
  lastSummaryAt = new Map<string, Date>(),
): UserRepository {
  const findByIdentity = async (channel: Channel, externalId: string) =>
    users.find((u) => u.channel === channel && u.externalId === externalId) ??
    null;
  const repository = {
    findById: async (id: string) => users.find((u) => u.id === id) ?? null,
    findByIdentity,
    // as the unique constraint: null when the identity is taken
    createWithCompany: async (channel: Channel, externalId: string) => {
      if (await findByIdentity(channel, externalId)) return null;
      const user: User = {
        id: `u${users.length + 1}`,
        companyId: `c${users.length + 1}`,
        channel,
        externalId,
        language: 'fr',
      };
      users.push(user);
      return user;
    },
    // a user never summarized: registered long ago
    findLastSummaryAt: async (userId: string) =>
      lastSummaryAt.get(userId) ?? new Date(0),
    saveLastSummaryAt: async (userId: string, at: Date) => {
      lastSummaryAt.set(userId, at);
    },
  } satisfies Record<keyof UserRepository, unknown>;
  return repository as unknown as UserRepository;
}
