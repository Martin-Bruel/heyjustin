import { Logger } from '../../logging/index.js';
import type { PrismaService } from '../../prisma/index.js';
import { SourceMessage } from '../models/source-message.js';
import { Ticket } from '../models/ticket.js';
import { TICKET_LOG_EVENTS } from '../ticket-log-events.js';
import { TicketRepository } from './ticket.repository.js';

type RowData = { status: Ticket['status']; statusChangedAt?: Date };

/**
 * The database is an edge: one ticket row, its status as stored; `written`
 * records the data of each write.
 */
function fakePrisma(storedStatus: Ticket['status']) {
  const row = { status: storedStatus };
  const written: RowData[] = [];
  const prisma = {
    ticket: {
      findUnique: async () => ({ ...row }),
      update: async ({ data }: { data: RowData }) => {
        written.push(data);
        row.status = data.status;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { status: Ticket['status'] };
        data: RowData;
      }) => {
        if (row.status !== where.status) return { count: 0 };
        written.push(data);
        row.status = data.status;
        return { count: 1 };
      },
    },
  };
  return { prisma: prisma as unknown as PrismaService, written };
}

const failedTicket = () => {
  const ticket = Ticket.create({
    id: 't1',
    companyId: 'c1',
    userId: 'u1',
    source: new SourceMessage('DISCORD', 'm1'),
  });
  ticket.fail('RECEIPT_UNREADABLE');
  return ticket;
};

/** The arguments of the log of a status change, after its message. */
const statusChange = (from: string, to: string, errorCode?: string) => [
  TICKET_LOG_EVENTS.statusChanged,
  { from, to, errorCode },
];

describe('TicketRepository', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('logs a status change it saves, with the error code of a FAILED ticket', async () => {
    const log = vi.spyOn(Logger.prototype, 'log');
    const repository = new TicketRepository(fakePrisma('RECEIVED').prisma);

    await repository.save(failedTicket());

    expect(log).toHaveBeenCalledWith(
      'Ticket status changed',
      ...statusChange('RECEIVED', 'FAILED', 'RECEIPT_UNREADABLE'),
    );
  });

  it('logs nothing when the status does not change', async () => {
    const log = vi.spyOn(Logger.prototype, 'log');
    const repository = new TicketRepository(fakePrisma('FAILED').prisma);

    await repository.save(failedTicket());

    expect(log).not.toHaveBeenCalled();
  });

  it('logs a conditional save only when it happens', async () => {
    const log = vi.spyOn(Logger.prototype, 'log');
    const repository = new TicketRepository(fakePrisma('RECEIVED').prisma);

    expect(await repository.saveIfStatus(failedTicket(), 'RECEIVED')).toBe(
      true,
    );
    expect(await repository.saveIfStatus(failedTicket(), 'RECEIVED')).toBe(
      false,
    );

    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(
      'Ticket status changed',
      ...statusChange('RECEIVED', 'FAILED', 'RECEIPT_UNREADABLE'),
    );
  });

  it('records when the status changed, for the summary', async () => {
    const changed = fakePrisma('RECEIVED');
    const unchanged = fakePrisma('FAILED');

    await new TicketRepository(changed.prisma).save(failedTicket());
    await new TicketRepository(unchanged.prisma).save(failedTicket());

    expect(changed.written[0].statusChangedAt).toBeInstanceOf(Date);
    expect(unchanged.written[0].statusChangedAt).toBeUndefined();
  });

  it('records it on a conditional save that changes the status', async () => {
    const { prisma, written } = fakePrisma('RECEIVED');

    await new TicketRepository(prisma).saveIfStatus(failedTicket(), 'RECEIVED');

    expect(written[0].statusChangedAt).toBeInstanceOf(Date);
  });
});
