/**
 * The tickets database, faked in memory for the specs of tickets (testing.md:
 * fake only what leaves the process).
 */
import { Prisma, type Ticket as TicketRow } from '../../src/prisma/index.js';
import type { SourceMessage } from '../../src/tickets/models/source-message.js';
import type { Ticket } from '../../src/tickets/models/ticket.js';
import type { TicketFile } from '../../src/tickets/models/ticket-file.js';
import { AnotherReceiptWaitingError } from '../../src/tickets/errors/another-receipt-waiting.error.js';
import {
  toTicket,
  toTicketRow,
} from '../../src/tickets/repositories/ticket-row.mapper.js';
import type { TicketRepository } from '../../src/tickets/repositories/ticket.repository.js';

/**
 * In-memory TicketRepository. Stores rows, as the database does: each read
 * returns a new Ticket, so two flows on the same ticket (a double click) do
 * not share an object. A plain object: the real class has a private Prisma
 * field, TypeScript does not accept another class in its place.
 */
export function inMemoryTickets() {
  const rows = new Map<string, TicketRow>();
  const files = new Map<string, TicketFile>();
  /** The row to store; `statusChangedAt` moves only with the status. */
  const rowOf = (ticket: Ticket): TicketRow => {
    const stored = rows.get(ticket.id);
    const row = toTicketRow(ticket);
    return {
      ...row,
      // what the database reads back from Prisma.DbNull
      vatLines:
        row.vatLines === Prisma.DbNull
          ? null
          : (row.vatLines as TicketRow['vatLines']),
      updatedAt: new Date(),
      statusChangedAt:
        stored && stored.status === ticket.status
          ? stored.statusChangedAt
          : new Date(),
    };
  };
  const repository = {
    findById: async (id: string) => {
      const row = rows.get(id);
      return row ? toTicket(row) : null;
    },
    findBySource: async (source: SourceMessage) => {
      const row = [...rows.values()].find(
        (r) =>
          r.channel === source.channel &&
          r.sourceMessageId === source.messageId,
      );
      return row ? toTicket(row) : null;
    },
    add: async (ticket: Ticket, file: TicketFile) => {
      const row = rowOf(ticket);
      // the unique column of the database: one waiting receipt per user
      const isPlaceTaken =
        row.connectionWaitUserId !== null &&
        [...rows.values()].some(
          (r) => r.connectionWaitUserId === row.connectionWaitUserId,
        );
      if (isPlaceTaken) throw new AnotherReceiptWaitingError(ticket.userId);
      rows.set(ticket.id, row);
      files.set(ticket.id, file);
    },
    save: async (ticket: Ticket) => {
      rows.set(ticket.id, rowOf(ticket));
    },
    saveIfStatus: async (ticket: Ticket, expected: Ticket['status']) => {
      if (rows.get(ticket.id)?.status !== expected) return false;
      rows.set(ticket.id, rowOf(ticket));
      return true;
    },
    findFile: async (ticketId: string) => files.get(ticketId) ?? null,
    findChangedSince: async (userId: string, since: Date) =>
      [...rows.values()]
        .filter((row) => row.userId === userId && row.statusChangedAt > since)
        .sort(
          (a, b) => a.statusChangedAt.getTime() - b.statusChangedAt.getTime(),
        )
        .map(toTicket),
    findPendingMatch: async (companyId: string) =>
      [...rows.values()]
        .filter(
          (row) =>
            row.status === 'PENDING_MATCH' && row.companyId === companyId,
        )
        .map(toTicket)
        .filter((ticket) => ticket.isPendingMatch()),
    findAwaitingTicketByCompanyId: async (companyId: string) => {
      const row = [...rows.values()].find(
        (r) => r.companyId === companyId && r.connectionWaitUserId !== null,
      );
      return row ? toTicket(row) : null;
    },
    findCompaniesWithPendingMatch: async () => [
      ...new Set(
        [...rows.values()]
          .filter((row) => row.status === 'PENDING_MATCH')
          .map((row) => row.companyId),
      ),
    ],
  } satisfies Record<keyof TicketRepository, unknown>;
  return {
    repository: repository as unknown as TicketRepository,
    /** the stored ticket, as a new read would return it */
    stored: (id: string) => {
      const row = rows.get(id);
      return row ? toTicket(row) : null;
    },
    rows,
    files,
  };
}
