import { currentLogContext } from '../../logging/index.js';
import type { TicketRepository } from '../repositories/ticket.repository.js';
import type { MatchTicketsService } from '../services/match-tickets.service.js';
import { TicketMatchingJob } from './ticket-matching.job.js';

function setup(companyIds: string[]) {
  const calls: { companyId: string; flowType: unknown }[] = [];
  let release: () => void = () => {};
  let block = false;
  const repository = {
    findCompaniesWithPendingMatch: async () => companyIds,
  } as unknown as TicketRepository;
  const matching = {
    matchCompany: async (companyId: string) => {
      calls.push({ companyId, flowType: currentLogContext()?.type });
      if (block) await new Promise<void>((resolve) => (release = resolve));
    },
  } as unknown as MatchTicketsService;
  return {
    job: new TicketMatchingJob(repository, matching),
    calls,
    blockNext: () => (block = true),
    release: () => release(),
  };
}

describe('TicketMatchingJob', () => {
  it('matches company by company, in a job log context', async () => {
    const { job, calls } = setup(['c1', 'c2']);

    await job.run();

    expect(calls).toEqual([
      { companyId: 'c1', flowType: 'job' },
      { companyId: 'c2', flowType: 'job' },
    ]);
  });

  it('skips a run while the previous one is going', async () => {
    const { job, calls, blockNext, release } = setup(['c1']);
    blockNext();

    const first = job.run();
    await new Promise((resolve) => setImmediate(resolve));
    await job.run();
    release();
    await first;

    expect(calls).toHaveLength(1);
  });
});
