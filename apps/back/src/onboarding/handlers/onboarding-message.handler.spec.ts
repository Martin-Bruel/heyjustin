import type { Channel, IncomingMessage } from '../../messaging/index.js';
import { MessagingGateway } from '../../messaging/index.js';
import { type User, UserMessagesService } from '../../users/index.js';
import { RecordingStrategy } from '../../../test/fakes/messaging.fake.js';
import { fakeUsers } from '../../../test/fakes/users.fake.js';
import { StartTrialService } from '../services/start-trial.service.js';
import { OnboardingMessageHandler } from './onboarding-message.handler.js';

/**
 * The real path from the gateway: UserMessagesService hands unknown senders
 * to the handler, then relays their message to the business modules.
 */
function setup() {
  const users: User[] = [];
  const userRepository = fakeUsers(users);
  const whatsApp = new RecordingStrategy('WHATSAPP');
  const discord = new RecordingStrategy('DISCORD');
  const messagingGateway = new MessagingGateway([whatsApp, discord]);
  const userMessagesService = new UserMessagesService(
    messagingGateway,
    userRepository,
  );
  new OnboardingMessageHandler(
    userMessagesService,
    new StartTrialService(userRepository, messagingGateway),
  ).onModuleInit();

  // what a business module (tickets) receives
  const relayed: [IncomingMessage, User][] = [];
  userMessagesService.onUserMessage(async (message, sender) => {
    relayed.push([message, sender]);
  });

  const strategyByChannel = { WHATSAPP: whatsApp, DISCORD: discord };
  const receive = (channel: Channel, senderId: string) =>
    strategyByChannel[channel].messageHandler!({
      channel,
      senderId,
      messageId: 'm1',
      text: 'Bonjour Justin',
      attachments: [],
    });

  return { receive, users, relayed };
}

describe('OnboardingMessageHandler', () => {
  it('starts a trial for an unknown WhatsApp number, whose message then goes on', async () => {
    const { receive, users, relayed } = setup();

    await receive('WHATSAPP', '33612345678');

    expect(users).toHaveLength(1);
    expect(relayed).toEqual([[expect.anything(), users[0]]]);
  });

  it('leaves an unknown Discord user ignored', async () => {
    const { receive, users, relayed } = setup();

    await receive('DISCORD', 'stranger');

    expect(users).toEqual([]);
    expect(relayed).toEqual([]);
  });
});
