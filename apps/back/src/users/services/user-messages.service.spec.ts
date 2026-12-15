import type {
  ButtonClick,
  ClickHandler,
  MessageHandler,
  IncomingMessage,
  MessagingGateway,
} from '../../messaging/index.js';
import {
  currentLogContext,
  type LogContext,
  runInLogContext,
  Logger,
} from '../../logging/index.js';
import type { User } from '../models/user.js';
import { UserMessagesService } from './user-messages.service.js';
import type { UserRepository } from '../repositories/user.repository.js';

const alice: User = {
  id: 'u1',
  companyId: 'c1',
  channel: 'DISCORD',
  externalId: 'alice',
  language: 'en',
};

function setup() {
  let gatewayHandler: MessageHandler | null = null;
  let gatewayClickHandler: ClickHandler | null = null;
  const messaging = {
    onMessage: (handler: MessageHandler) => {
      gatewayHandler = handler;
    },
    onButtonClick: (handler: ClickHandler) => {
      gatewayClickHandler = handler;
    },
  } as unknown as MessagingGateway;
  const users = {
    findByIdentity: async (channel: string, externalId: string) =>
      channel === alice.channel && externalId === alice.externalId
        ? alice
        : null,
  } as unknown as UserRepository;

  const service = new UserMessagesService(messaging, users);
  const received: [IncomingMessage, User][] = [];
  const contexts: (LogContext | undefined)[] = [];
  service.onUserMessage(async (message, sender) => {
    received.push([message, sender]);
    contexts.push(currentLogContext());
  });

  /** Simulates a message arriving on the gateway, which opens the log context. */
  const deliver = (senderId: string) =>
    runInLogContext(
      { type: 'message', channel: 'DISCORD', messageId: 'm1' },
      () =>
        gatewayHandler!({
          channel: 'DISCORD',
          senderId,
          messageId: 'm1',
          text: 'hello',
          attachments: [],
        }),
    );

  const clicks: [ButtonClick, User][] = [];
  service.onUserClick(async (click, sender) => {
    clicks.push([click, sender]);
  });
  const click = (senderId: string) =>
    gatewayClickHandler!({
      channel: 'DISCORD',
      senderId,
      messageId: 'recap-1',
      buttonId: 'ticket:validate:t1',
    });

  return { service, deliver, received, contexts, click, clicks };
}

describe('UserMessagesService', () => {
  it('relays messages from registered users with their identified sender', async () => {
    const { deliver, received, contexts } = setup();

    await deliver('alice');

    expect(received).toHaveLength(1);
    expect(received[0][1]).toBe(alice);
    // the rest of the flow logs with the user's ids
    expect(contexts[0]).toEqual({
      type: 'message',
      channel: 'DISCORD',
      messageId: 'm1',
      userId: 'u1',
      companyId: 'c1',
    });
  });

  it('drops messages from unknown senders, logging only the last 4 digits', async () => {
    const logs = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    const { deliver, received } = setup();

    await deliver('33612345678');

    expect(received).toEqual([]);
    expect(logs).toHaveBeenCalledWith(
      'Message from an unknown sender ignored',
      'users.sender.unknown',
      { senderIdLast4: '5678' },
    );
    expect(JSON.stringify(logs.mock.calls)).not.toContain('33612345678');
    logs.mockRestore();
  });

  describe('with a module registering unknown senders', () => {
    const bob: User = { ...alice, id: 'u2', externalId: '33612345678' };

    it('relays the message of the sender it registers', async () => {
      const { service, deliver, received, contexts } = setup();
      const handled: string[] = [];
      service.onUnknownSender(async (message) => {
        handled.push(message.senderId);
        return bob;
      });

      await deliver('33612345678');

      expect(handled).toEqual(['33612345678']);
      expect(received).toHaveLength(1);
      expect(received[0][1]).toBe(bob);
      expect(contexts[0]).toMatchObject({ userId: 'u2', companyId: 'c1' });
    });

    it('never asks it about a registered user', async () => {
      const { service, deliver, received } = setup();
      const handled: string[] = [];
      service.onUnknownSender(async (message) => {
        handled.push(message.senderId);
        return null;
      });

      await deliver('alice');

      expect(handled).toEqual([]);
      expect(received[0][1]).toBe(alice);
    });

    it('drops the message of a sender it leaves unregistered', async () => {
      const logs = vi
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => {});
      const { service, deliver, received } = setup();
      service.onUnknownSender(async () => null);

      await deliver('33612345678');

      expect(received).toEqual([]);
      expect(logs).toHaveBeenCalledWith(
        'Message from an unknown sender ignored',
        'users.sender.unknown',
        { senderIdLast4: '5678' },
      );
      logs.mockRestore();
    });

    it('accepts one module only', () => {
      const { service } = setup();
      service.onUnknownSender(async () => null);

      expect(() => service.onUnknownSender(async () => null)).toThrow(
        'An unknown sender handler is already registered',
      );
    });
  });

  it('relays clicks of registered users only', async () => {
    const { click, clicks } = setup();

    await click('alice');
    await click('stranger');

    expect(clicks).toHaveLength(1);
    expect(clicks[0][0].buttonId).toBe('ticket:validate:t1');
    expect(clicks[0][1]).toBe(alice);
  });
});
