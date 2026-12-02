import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/index.js';
import type { SourceMessage } from '../models/source-message.js';
import type { PendingMatchTicket, Ticket } from '../models/ticket.js';
import { TicketFile } from '../models/ticket-file.js';
import { TICKET_LOG_EVENTS } from '../ticket-log-events.js';
import { toTicket, toTicketRow } from './ticket-row.mapper.js';

/**
 * Stores and loads tickets. Takes and returns domain Tickets only: services
 * never see a Prisma type, the mapper converts the flat row to the state union.
 * Logs every status change it saves (`ticket.status.changed`, with the
 * issue of a FAILED or MANUAL ticket), so flows do not.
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

  /** The companies with tickets awaiting their bank transaction. */
  async findCompaniesWithPendingMatch(): Promise<string[]> {
    const rows = await this.prismaService.ticket.findMany({
      where: { status: 'PENDING_MATCH' },
      select: { companyId: true },
      distinct: ['companyId'],
    });
    return rows.map((row) => row.companyId);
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
  async add(ticket: Ticket, file: TicketFile): Promise<void> {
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
  }

  /** Updates an existing ticket; logs its status change, if any. */
  async save(ticket: Ticket): Promise<void> {
    const { id, ...data } = toTicketRow(ticket);
    // the stored status, to tell whether it changes
    const stored = await this.prismaService.ticket.findUnique({
      where: { id },
      select: { status: true },
    });
    await this.prismaService.ticket.update({ where: { id }, data });
    if (stored && stored.status !== ticket.status) {
      this.logStatusChange(stored.status, ticket);
    }
  }

  /**
   * Saves the recap's message id only: never overwrites a status changed
   * meanwhile (a click on that recap).
   */
  async saveRecapMessageId(ticket: Ticket): Promise<void> {
    await this.prismaService.ticket.update({
      where: { id: ticket.id },
      data: { recapMessageId: ticket.recapMessageId },
    });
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
    const { count } = await this.prismaService.ticket.updateMany({
      where: { id, status: expected },
      data,
    });
    const saved = count === 1;
    if (saved && expected !== ticket.status) {
      this.logStatusChange(expected, ticket);
    }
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

  /** With the issue of a FAILED or MANUAL ticket: why it stopped there. */
  private logStatusChange(from: Ticket['status'], ticket: Ticket): void {
    const { state } = ticket;
    this.logger.log('Ticket status changed', {
      event: TICKET_LOG_EVENTS.statusChanged,
      from,
      to: state.status,
      issue:
        state.status === 'FAILED' || state.status === 'MANUAL'
          ? state.issue
          : undefined,
    });
  }
}
