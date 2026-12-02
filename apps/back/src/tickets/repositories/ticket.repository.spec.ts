import { Logger } from '@nestjs/common';
import type { PrismaService } from '../../prisma/index.js';
import { SourceMessage } from '../models/source-message.js';
import { Ticket } from '../models/ticket.js';
import { TICKET_LOG_EVENTS } from '../ticket-log-events.js';
import { TicketRepository } from './ticket.repository.js';

/** The database is an edge: one ticket row, its status as stored. */
function fakePrisma(storedStatus: Ticket['status']) {
  const row = { status: storedStatus };
  const prisma = {
    ticket: {
      findUnique: async () => ({ ...row }),
      update: async ({ data }: { data: { status: Ticket['status'] } }) => {
        row.status = data.status;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { status: Ticket['status'] };
        data: { status: Ticket['status'] };
      }) => {
        if (row.status !== where.status) return { count: 0 };
        row.status = data.status;
        return { count: 1 };
      },
    },
  };
  return prisma as unknown as PrismaService;
}

const failedTicket = () => {
  const ticket = Ticket.create({
    id: 't1',
    companyId: 'c1',
    userId: 'u1',
    source: new SourceMessage('DISCORD', 'm1'),
  });
  ticket.fail('unreadable');
  return ticket;
};

const statusChange = (from: string, to: string, issue?: string) => ({
  event: TICKET_LOG_EVENTS.statusChanged,
  from,
  to,
  issue,
});

describe('TicketRepository', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('logs a status change it saves, with the issue of a FAILED ticket', async () => {
    const log = vi.spyOn(Logger.prototype, 'log');
    const repository = new TicketRepository(fakePrisma('RECEIVED'));

    await repository.save(failedTicket());

    expect(log).toHaveBeenCalledWith(
      'Ticket status changed',
      statusChange('RECEIVED', 'FAILED', 'unreadable'),
    );
  });

  it('logs nothing when the status does not change', async () => {
    const log = vi.spyOn(Logger.prototype, 'log');
    const repository = new TicketRepository(fakePrisma('FAILED'));

    await repository.save(failedTicket());

    expect(log).not.toHaveBeenCalled();
  });

  it('logs a conditional save only when it happens', async () => {
    const log = vi.spyOn(Logger.prototype, 'log');
    const repository = new TicketRepository(fakePrisma('RECEIVED'));

    expect(await repository.saveIfStatus(failedTicket(), 'RECEIVED')).toBe(
      true,
    );
    expect(await repository.saveIfStatus(failedTicket(), 'RECEIVED')).toBe(
      false,
    );

    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(
      'Ticket status changed',
      statusChange('RECEIVED', 'FAILED', 'unreadable'),
    );
  });
});
