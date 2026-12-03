/** The users database, faked by a fixed list of users. */
import type { Channel } from '../../src/messaging/index.js';
import type { User, UserRepository } from '../../src/users/index.js';

export function fakeUsers(
  users: User[],
  /** when each user last got a summary, by user id */
  lastSummaryAt = new Map<string, Date>(),
): UserRepository {
  const repository = {
    findById: async (id: string) => users.find((u) => u.id === id) ?? null,
    findByIdentity: async (channel: Channel, externalId: string) =>
      users.find((u) => u.channel === channel && u.externalId === externalId) ??
      null,
    // a user never summarized: registered long ago
    findLastSummaryAt: async (userId: string) =>
      lastSummaryAt.get(userId) ?? new Date(0),
    saveLastSummaryAt: async (userId: string, at: Date) => {
      lastSummaryAt.set(userId, at);
    },
  } satisfies Record<keyof UserRepository, unknown>;
  return repository as unknown as UserRepository;
}
