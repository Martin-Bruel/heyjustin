/**
 * Fakes of the edges of tickets, shared by its specs (testing.md: fake only
 * what leaves the process). Not built: excluded in tsconfig.build.json.
 */
import {
  type Channel,
  ChannelStrategy,
  type ClickHandler,
  type MessageEdit,
  type OutgoingMessage,
  type ProcessingTarget,
  type ReactionUpdate,
} from '../../messaging/index.js';
import {
  type NewPennylaneSupplier,
  PennylaneApiError,
  type PennylaneInvoicesService,
  type PennylaneInvoiceStatus,
  type PennylaneSupplier,
  type PennylaneSuppliersService,
  type PennylaneTransaction,
  type PennylaneTransactionsService,
  type SupplierInvoiceImport,
} from '../../pennylane/index.js';
import type { Ticket as TicketRow } from '../../prisma/index.js';
import type { User, UserRepository } from '../../users/index.js';
import type { SourceMessage } from '../models/source-message.js';
import type { Ticket } from '../models/ticket.js';
import type { TicketFile } from '../models/ticket-file.js';
import { toTicket, toTicketRow } from '../repositories/ticket-row.mapper.js';
import type { TicketRepository } from '../repositories/ticket.repository.js';

/**
 * In-memory TicketRepository. Stores rows, as the database does: each read
 * returns a new Ticket, so two flows on the same ticket (a double click) do
 * not share an object. A plain object: the real class has a private Prisma
 * field, TypeScript does not accept another class in its place.
 */
export function inMemoryTickets() {
  const rows = new Map<string, TicketRow>();
  const files = new Map<string, TicketFile>();
  const rowOf = (ticket: Ticket): TicketRow => ({
    ...toTicketRow(ticket),
    updatedAt: new Date(),
  });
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
      rows.set(ticket.id, rowOf(ticket));
      files.set(ticket.id, file);
    },
    save: async (ticket: Ticket) => {
      rows.set(ticket.id, rowOf(ticket));
    },
    saveRecapMessageId: async (ticket: Ticket) => {
      const row = rows.get(ticket.id);
      if (row) row.recapMessageId = ticket.recapMessageId;
    },
    saveIfStatus: async (ticket: Ticket, expected: Ticket['status']) => {
      if (rows.get(ticket.id)?.status !== expected) return false;
      rows.set(ticket.id, rowOf(ticket));
      return true;
    },
    findFile: async (ticketId: string) => files.get(ticketId) ?? null,
    findPendingMatch: async (companyId: string) =>
      [...rows.values()]
        .filter(
          (row) =>
            row.status === 'PENDING_MATCH' && row.companyId === companyId,
        )
        .map(toTicket)
        .filter((ticket) => ticket.isPendingMatch()),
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

export function fakeUsers(users: User[]): UserRepository {
  return {
    findById: async (id: string) => users.find((u) => u.id === id) ?? null,
    findByIdentity: async (channel: Channel, externalId: string) =>
      users.find((u) => u.channel === channel && u.externalId === externalId) ??
      null,
  } as unknown as UserRepository;
}

/** A messaging app that records what we send, plugged into the real gateway. */
export class RecordingStrategy extends ChannelStrategy {
  readonly channel = 'DISCORD';
  readonly sent: Omit<OutgoingMessage, 'channel'>[] = [];
  readonly edits: Omit<MessageEdit, 'channel'>[] = [];
  readonly reactions: Omit<ReactionUpdate, 'channel'>[] = [];
  /** processing indicators shown, and whether each was stopped */
  readonly processing: { messageId: string; stopped: () => boolean }[] = [];
  /** makes showProcessing fail, like an app refusing it */
  processingError: Error | null = null;
  clickHandler: ClickHandler | null = null;

  listen() {}
  listenToClicks(handler: ClickHandler) {
    this.clickHandler = handler;
  }
  /** Returns `sent-<n>`, the n-th message sent. */
  async send(message: Omit<OutgoingMessage, 'channel'>) {
    this.sent.push(message);
    return `sent-${this.sent.length}`;
  }
  async edit(edit: Omit<MessageEdit, 'channel'>) {
    this.edits.push(edit);
  }
  async showProcessing(
    target: Omit<ProcessingTarget, 'channel'>,
    signal: AbortSignal,
  ) {
    if (this.processingError) throw this.processingError;
    this.processing.push({
      messageId: target.messageId,
      stopped: () => signal.aborted,
    });
  }
  async react(update: Omit<ReactionUpdate, 'channel'>) {
    this.reactions.push(update);
  }
  async download() {
    return Buffer.from('');
  }
}

/**
 * Pennylane is an edge: faked by its services (the module's own spec fakes
 * HTTP), the same for every company.
 */
export function fakePennylane(
  options: {
    /** no token for the company: every call throws notConnected */
    notConnected?: boolean;
    /** the company's suppliers, or the error listing them throws */
    suppliers?: PennylaneSupplier[] | Error;
    importError?: PennylaneApiError;
    uploadError?: PennylaneApiError;
    /** the bank transactions, any day */
    transactions?: PennylaneTransaction[];
    /** invoices matched already in Pennylane, by someone else */
    reconciledElsewhere?: number[];
    /** invoices deleted in Pennylane */
    deletedInvoices?: number[];
    /** makes the transactions lookup fail */
    transactionsError?: PennylaneApiError;
  } = {},
) {
  const created: NewPennylaneSupplier[] = [];
  const imports: SupplierInvoiceImport[] = [];
  const matches: { invoiceId: number; transactionId: number }[] = [];
  const listedRanges: { from: Date; to: Date }[] = [];
  let uploads = 0;
  const checkConnected = () => {
    if (options.notConnected) throw new PennylaneApiError('notConnected', {});
  };
  const isReconciled = (invoiceId: number) =>
    (options.reconciledElsewhere ?? []).includes(invoiceId) ||
    matches.some((match) => match.invoiceId === invoiceId);

  const suppliers = {
    list: async () => {
      checkConnected();
      if (options.suppliers instanceof Error) throw options.suppliers;
      return options.suppliers ?? [];
    },
    create: async (_companyId: string, supplier: NewPennylaneSupplier) => {
      checkConnected();
      created.push(supplier);
      return { id: 99, ...supplier };
    },
  } satisfies Record<keyof PennylaneSuppliersService, unknown>;
  const invoices = {
    uploadFile: async () => {
      checkConnected();
      uploads++;
      if (options.uploadError) throw options.uploadError;
      return 10;
    },
    importSupplierInvoice: async (
      _companyId: string,
      invoice: SupplierInvoiceImport,
    ) => {
      checkConnected();
      imports.push(invoice);
      if (options.importError) throw options.importError;
      return 20;
    },
    findInvoiceStatusByIds: async (
      _companyId: string,
      ids: number[],
    ): Promise<PennylaneInvoiceStatus[]> => {
      checkConnected();
      return ids
        .filter((id) => !options.deletedInvoices?.includes(id))
        .map((id) => ({
          id,
          reconciled: isReconciled(id),
          archived: false,
        }));
    },
    matchTransaction: async (
      _companyId: string,
      invoiceId: number,
      transactionId: number,
    ) => {
      matches.push({ invoiceId, transactionId });
    },
  } satisfies Record<keyof PennylaneInvoicesService, unknown>;
  const transactions = {
    listBetween: async (_companyId: string, from: Date, to: Date) => {
      checkConnected();
      listedRanges.push({ from, to });
      if (options.transactionsError) throw options.transactionsError;
      return (options.transactions ?? []).filter(
        (t) => t.date >= from && t.date <= to,
      );
    },
  } satisfies Record<keyof PennylaneTransactionsService, unknown>;

  return {
    suppliers: suppliers as unknown as PennylaneSuppliersService,
    invoices: invoices as unknown as PennylaneInvoicesService,
    transactions: transactions as unknown as PennylaneTransactionsService,
    created,
    imports,
    matches,
    listedRanges,
    uploads: () => uploads,
  };
}
