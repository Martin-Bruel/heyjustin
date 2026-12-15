import { Logger } from '../../logging/index.js';
import {
  type IncomingMessage,
  MessagingGateway,
  MessagingUnavailableError,
  type OutgoingMessage,
} from '../../messaging/index.js';
import type { User } from '../../users/index.js';
import { RecordingStrategy } from '../../../test/fakes/messaging.fake.js';
import { fakeUsers } from '../../../test/fakes/users.fake.js';
import { StartTrialService } from './start-trial.service.js';

const PHONE_NUMBER = '33612345678';

const firstMessage = (
  attachments: IncomingMessage['attachments'] = [],
): IncomingMessage => ({
  channel: 'WHATSAPP',
  senderId: PHONE_NUMBER,
  messageId: 'wamid.1',
  text: attachments.length > 0 ? null : 'Bonjour Justin',
  attachments,
});

const receipt = { ref: 'media-1', contentType: 'image/jpeg', filename: null };

/** The database and WhatsApp are the edges: a list of users, a recording app. */
function setup(registeredUsers: User[] = []) {
  const users = [...registeredUsers];
  const whatsApp = new RecordingStrategy('WHATSAPP');
  const service = new StartTrialService(
    fakeUsers(users),
    new MessagingGateway([whatsApp]),
  );
  return { service, users, whatsApp };
}

describe('StartTrialService', () => {
  it('registers the number with a company of its own, in French', async () => {
    const { service, users } = setup();

    const user = await service.start(firstMessage());

    expect(user).toMatchObject({
      channel: 'WHATSAPP',
      externalId: PHONE_NUMBER,
      language: 'fr',
    });
    expect(users).toEqual([user]);
  });

  it('greets a first message without a receipt, asking for one', async () => {
    const { service, whatsApp } = setup();

    await service.start(firstMessage());

    expect(whatsApp.sent).toEqual([
      {
        recipientId: PHONE_NUMBER,
        text: expect.stringContaining('Envoyez-moi la photo ou le PDF'),
      },
    ]);
  });

  it('lets a first receipt get its recap instead of a welcome', async () => {
    const { service, whatsApp } = setup();

    const user = await service.start(firstMessage([receipt]));

    expect(user).not.toBeNull();
    expect(whatsApp.sent).toEqual([]);
  });

  it('gives the user their other first message registered meanwhile, greeted once', async () => {
    const registeredMeanwhile: User = {
      id: 'u9',
      companyId: 'c9',
      channel: 'WHATSAPP',
      externalId: PHONE_NUMBER,
      language: 'fr',
    };
    const { service, users, whatsApp } = setup([registeredMeanwhile]);

    const user = await service.start(firstMessage());

    expect(user).toBe(registeredMeanwhile);
    expect(users).toHaveLength(1);
    expect(whatsApp.sent).toEqual([]);
  });

  it('starts the trial even when the welcome cannot be sent', async () => {
    const warn = vi
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => {});
    const { service, users, whatsApp } = setup();
    whatsApp.send = async (_message: Omit<OutgoingMessage, 'channel'>) => {
      throw new MessagingUnavailableError('WHATSAPP');
    };

    const user = await service.start(firstMessage());

    expect(users).toEqual([user]);
    expect(warn).toHaveBeenCalledWith(
      'Welcome not sent',
      'onboarding.welcome.not_sent',
      expect.anything(),
    );
    warn.mockRestore();
  });

  it('never logs the phone number', async () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    const { service } = setup();

    await service.start(firstMessage());

    expect(log).toHaveBeenCalledWith(
      'Trial started',
      'onboarding.trial.started',
      { withFile: false },
    );
    expect(JSON.stringify(log.mock.calls)).not.toContain(PHONE_NUMBER);
    log.mockRestore();
  });
});
