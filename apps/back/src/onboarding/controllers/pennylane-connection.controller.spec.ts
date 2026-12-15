import {
  type INestApplication,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { PennylaneUnavailableError } from '../../pennylane/index.js';
import { ConnectionLinkExpiredError } from '../errors/connection-link-expired.error.js';
import { PennylaneTokenRefusedError } from '../errors/pennylane-token-refused.error.js';
import { ConnectPennylaneService } from '../services/connect-pennylane.service.js';
import { PennylaneConnectionController } from './pennylane-connection.controller.js';

describe('PennylaneConnectionController', () => {
  let app: INestApplication;
  /** what the service throws next, `null`: it succeeds */
  let failure: Error | null = null;
  const calls: unknown[][] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [PennylaneConnectionController],
      providers: [
        {
          provide: ConnectPennylaneService,
          useValue: {
            getConnectionLink: async (...args: unknown[]) => {
              calls.push(args);
              if (failure) throw failure;
            },
            connect: async (...args: unknown[]) => {
              calls.push(args);
              if (failure) throw failure;
            },
          },
        },
      ],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    // as in main.ts
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    failure = null;
    calls.length = 0;
  });

  const connect = (body: object) =>
    request(app.getHttpServer()).post('/pennylane-connection').send(body);

  it('connects with the code and the token, trimmed', async () => {
    const response = await connect({ code: 'the-code', token: ' a-token\n' });

    expect(response.status).toBe(204);
    expect(calls).toEqual([['the-code', 'a-token']]);
  });

  it('checks a link', async () => {
    const response = await request(app.getHttpServer())
      .post('/pennylane-connection/check')
      .send({ code: 'the-code' });

    expect(response.status).toBe(204);
    expect(calls).toEqual([['the-code']]);
  });

  it('answers 400 to a body without its code or token', async () => {
    expect((await connect({ code: 'the-code' })).status).toBe(400);
    expect((await connect({ token: 'a-token' })).status).toBe(400);
    expect(calls).toEqual([]);
  });

  it('answers 410 to a link used, expired or unknown', async () => {
    failure = new ConnectionLinkExpiredError();

    expect((await connect({ code: 'x', token: 'y' })).status).toBe(410);
    const check = await request(app.getHttpServer())
      .post('/pennylane-connection/check')
      .send({ code: 'x' });
    expect(check.status).toBe(410);
  });

  it('answers 422 to a refused token, with the missing scopes', async () => {
    failure = new PennylaneTokenRefusedError('missing_scopes', [
      'supplier_invoices:all',
    ]);

    const response = await connect({ code: 'x', token: 'y' });

    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({
      reason: 'missing_scopes',
      missingScopes: ['supplier_invoices:all'],
    });
  });

  it('answers 503 when Pennylane does not answer', async () => {
    failure = new PennylaneUnavailableError();

    expect((await connect({ code: 'x', token: 'y' })).status).toBe(503);
  });

  it('answers 500 to an unknown error, never with its text', async () => {
    failure = new Error('connect ECONNREFUSED 10.0.0.3');

    const response = await connect({ code: 'x', token: 'y' });

    expect(response.status).toBe(500);
    expect(response.text).not.toContain('ECONNREFUSED');
  });
});
