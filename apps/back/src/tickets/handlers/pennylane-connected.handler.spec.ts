import type { INestApplication } from '@nestjs/common';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { Logger } from '../../logging/index.js';
import {
  PENNYLANE_CONNECTED,
  PennylaneConnectedEvent,
} from '../../onboarding/index.js';
import { ReceiveTicketService } from '../services/receive-ticket.service.js';
import { PennylaneConnectedHandler } from './pennylane-connected.handler.js';

describe('PennylaneConnectedHandler', () => {
  let app: INestApplication;
  /** the companies whose waiting receipt was read again */
  const readAgain: string[] = [];
  /** what reading them again throws next, `null`: it succeeds */
  let failure: Error | null = null;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [EventEmitterModule.forRoot()],
      providers: [
        PennylaneConnectedHandler,
        {
          provide: ReceiveTicketService,
          useValue: {
            readAgainAfterConnection: async (companyId: string) => {
              readAgain.push(companyId);
              if (failure) throw failure;
            },
          },
        },
      ],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    // the @OnEvent listeners are bound when the app starts
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    readAgain.length = 0;
    failure = null;
  });
  afterEach(() => vi.restoreAllMocks());

  const announceConnection = (companyId: string) =>
    app
      .get(EventEmitter2)
      .emit(PENNYLANE_CONNECTED, new PennylaneConnectedEvent(companyId));

  it('reads again the receipt of the company that connected Pennylane', async () => {
    announceConnection('c1');

    await vi.waitFor(() => expect(readAgain).toEqual(['c1']));
  });

  it('logs a failure to read them again as an incident', async () => {
    const error = vi
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    failure = new Error('database down');

    announceConnection('c1');

    await vi.waitFor(() =>
      expect(error).toHaveBeenCalledWith(
        'Waiting receipt not read again',
        'ticket.read_again.failed',
        { error: failure },
      ),
    );
  });
});
