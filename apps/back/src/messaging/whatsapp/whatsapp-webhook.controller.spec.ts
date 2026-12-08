import { createHmac } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { type WhatsAppConfig, whatsAppConfig } from './whatsapp.config.js';
import { WhatsAppSignatureGuard } from './whatsapp-signature.guard.js';
import { WhatsAppStrategy } from './whatsapp.strategy.js';
import { WhatsAppWebhookController } from './whatsapp-webhook.controller.js';

const config = {
  accessToken: 'a-token',
  phoneNumberId: '1234',
  appSecret: 'the-app-secret',
  verifyToken: 'the-verify-token',
} satisfies WhatsAppConfig;

const notification = JSON.stringify({
  object: 'whatsapp_business_account',
  entry: [],
});
const signatureOf = (body: string, secret = config.appSecret) =>
  `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;

describe('WhatsAppWebhookController', () => {
  let app: INestApplication;
  const received: unknown[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [WhatsAppWebhookController],
      providers: [
        WhatsAppSignatureGuard,
        { provide: whatsAppConfig.KEY, useValue: config },
        {
          provide: WhatsAppStrategy,
          useValue: {
            receive: (body: unknown) => received.push(body),
          },
        },
      ],
    }).compile();
    // the same option as main.ts: the signature is checked on the raw body
    app = moduleRef.createNestApplication({ rawBody: true, logger: false });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    received.length = 0;
  });

  describe("Meta's URL check", () => {
    it('echoes the challenge for our verify token', async () => {
      const response = await request(app.getHttpServer())
        .get('/webhooks/whatsapp')
        .query({
          'hub.mode': 'subscribe',
          'hub.verify_token': config.verifyToken,
          'hub.challenge': '1158201444',
        });

      expect(response.status).toBe(200);
      expect(response.text).toBe('1158201444');
    });

    it('refuses another verify token', async () => {
      const response = await request(app.getHttpServer())
        .get('/webhooks/whatsapp')
        .query({
          'hub.mode': 'subscribe',
          'hub.verify_token': 'a-guess',
          'hub.challenge': '1158201444',
        });

      expect(response.status).toBe(403);
    });
  });

  describe('a notification', () => {
    const post = (signature?: string) => {
      const call = request(app.getHttpServer())
        .post('/webhooks/whatsapp')
        .set('Content-Type', 'application/json');
      if (signature) call.set('X-Hub-Signature-256', signature);
      return call.send(notification);
    };

    it('is passed on, and answered 200, when Meta signed it', async () => {
      const response = await post(signatureOf(notification));

      expect(response.status).toBe(200);
      expect(received).toEqual([JSON.parse(notification)]);
    });

    it.each([
      ['unsigned', undefined],
      ['signed with another secret', signatureOf(notification, 'another')],
      ['signed for another body', signatureOf('{}')],
    ])('is refused when %s', async (_case, signature) => {
      const response = await post(signature);

      expect(response.status).toBe(403);
      expect(received).toEqual([]);
    });
  });
});
