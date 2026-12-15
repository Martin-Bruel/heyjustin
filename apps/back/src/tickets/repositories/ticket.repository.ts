import { Logger } from '../../logging/index.js';
import { Injectable } from '@nestjs/common';
import { Prisma, PrismaService } from '../../prisma/index.js';
import { AnotherReceiptWaitingError } from '../errors/another-receipt-waiting.error.js';
import type { SourceMessage } from '../models/source-message.js';
import type { PendingMatchTicket, Ticket } from '../models/ticket.js';
import { TicketFile } from '../models/ticket-file.js';
import { TICKET_LOG_EVENTS } from '../ticket-log-events.js';
import { toTicket, toTicketRow } from './ticket-row.mapper.js';

/**
 * Stores and loads tickets. Takes and returns domain Tickets only: services
 * never see a Prisma type, the mapper converts the flat row to the state union.
 * Logs every status change it saves (`ticket.status.changed`, with the
 * error code of a FAILED or MANUAL ticket), so flows do not, and records when it
 * happened (`statusChangedAt`, for the summary).
 */
@Injectable()
export class TicketRepository {
  private readonly logger = new Logger(TicketRepository.name);

  constructor(private readonly prismaService: PrismaService) {}

  async findById(id: string): Promise<Ticket | null> {
    const row = await this.prismaService.ticket.findUnique({ where: { id } });
    return row ? toTicket(row) : null;
  }

  /** The company's tickets awaiting their bank transaction. */
  async findPendingMatch(companyId: string): Promise<PendingMatchTicket[]> {
    const rows = await this.prismaService.ticket.findMany({
      where: { companyId, status: 'PENDING_MATCH' },
    });
    return rows.map(toTicket).filter((ticket) => ticket.isPendingMatch());
  }

  /**
   * The company's ticket waiting for the connection to Pennylane: being
   * read, or read, before it (decision 034); `null` if none. One at most:
   * one per user (a unique column), and a trial company has one user.
   */
  async findAwaitingTicketByCompanyId(
    companyId: string,
  ): Promise<Ticket | null> {
    const row = await this.prismaService.ticket.findFirst({
      where: { companyId, connectionWaitUserId: { not: null } },
    });
    return row ? toTicket(row) : null;
  }

  /** The companies with tickets awaiting their bank transaction. */
  async findCompaniesWithPendingMatch(): Promise<string[]> {
    const rows = await this.prismaService.ticket.findMany({
      where: { status: 'PENDING_MATCH' },
      select: { companyId: true },
      distinct: ['companyId'],
    });
    return rows.map((row) => row.companyId);
  }

  /** The user's tickets whose status changed after `since`, the oldest first. */
  async findChangedSince(userId: string, since: Date): Promise<Ticket[]> {
    const rows = await this.prismaService.ticket.findMany({
      where: { userId, statusChangedAt: { gt: since } },
      orderBy: { statusChangedAt: 'asc' },
    });
    return rows.map(toTicket);
  }

  /** Used for idempotency: a channel may deliver the same message several times. */
  async findBySource(source: SourceMessage): Promise<Ticket | null> {
    const row = await this.prismaService.ticket.findUnique({
      where: {
        channel_sourceMessageId: {
          channel: source.channel,
          sourceMessageId: source.messageId,
        },
      },
    });
    return row ? toTicket(row) : null;
  }

  /** Stores a new ticket together with its file, atomically. */
  /**
   * Throws an AnotherReceiptWaitingError when the ticket waits for the
   * connection and its user already has one waiting.
   */
  async add(ticket: Ticket, file: TicketFile): Promise<void> {
    try {
      // nested create: ticket and file are inserted in a single transaction
      await this.prismaService.ticket.create({
        data: {
          ...toTicketRow(ticket),
          file: {
            create: {
              mimeType: file.mimeType,
              filename: file.filename,
              data: new Uint8Array(file.data),
            },
          },
        },
      });
    } catch (error) {
      // the unique place of the user (connectionWaitUserId) is taken; or the
      // same message delivered twice at once (the other unique column),
      // ignored all the same
      const isAnotherWaiting =
        ticket.isWaitingForConnection &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002';
      if (isAnotherWaiting) throw new AnotherReceiptWaitingError(ticket.userId);
      throw error;
    }
  }

  /** Updates an existing ticket; logs its status change, if any. */
  async save(ticket: Ticket): Promise<void> {
    const { id, ...data } = toTicketRow(ticket);
    // the stored status, to tell whether it changes
    const stored = await this.prismaService.ticket.findUnique({
      where: { id },
      select: { status: true },
    });
    const statusChanged = stored !== null && stored.status !== ticket.status;
    await this.prismaService.ticket.update({
      where: { id },
      data: statusChanged ? { ...data, statusChangedAt: new Date() } : data,
    });
    if (statusChanged) this.logStatusChange(stored.status, ticket);
  }

  /**
   * Saves the ticket only if it is still `expected` in the database: false
   * when another flow changed it first (e.g. a double click on Validate).
   */
  async saveIfStatus(
    ticket: Ticket,
    expected: Ticket['status'],
  ): Promise<boolean> {
    const { id, ...data } = toTicketRow(ticket);
    const statusChanged = expected !== ticket.status;
    const { count } = await this.prismaService.ticket.updateMany({
      where: { id, status: expected },
      data: statusChanged ? { ...data, statusChangedAt: new Date() } : data,
    });
    const saved = count === 1;
    if (saved && statusChanged) this.logStatusChange(expected, ticket);
    return saved;
  }

  async findFile(ticketId: string): Promise<TicketFile | null> {
    const row = await this.prismaService.ticketFile.findUnique({
      where: { ticketId },
    });
    if (!row) return null;
    // Prisma returns Bytes as a Uint8Array
    return new TicketFile(row.mimeType, row.filename, Buffer.from(row.data));
  }

  /** With the error code of a FAILED or MANUAL ticket: why it stopped there. */
  private logStatusChange(from: Ticket['status'], ticket: Ticket): void {
    const { state } = ticket;
    this.logger.log('Ticket status changed', TICKET_LOG_EVENTS.statusChanged, {
      from,
      to: state.status,
      errorCode:
        state.status === 'FAILED' || state.status === 'MANUAL'
          ? state.errorCode
          : undefined,
    });
  }
}
