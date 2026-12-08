import type { ButtonClick, IncomingMessage } from '../message.types.js';
import type { WhatsAppClient } from './whatsapp.client.js';
import type { WhatsAppConfig } from './whatsapp.config.js';
import type { WhatsAppOutgoingMessage } from './whatsapp.models.js';
import { WhatsAppStrategy } from './whatsapp.strategy.js';

const OUR_NUMBER_ID = '1234';

/** A notification of the messages received on `phoneNumberId`. */
const notificationOf = (
  messages: Record<string, unknown>[],
  phoneNumberId = OUR_NUMBER_ID,
) => ({
  object: 'whatsapp_business_account',
  entry: [
    {
      id: 'waba-id',
      changes: [
        {
          field: 'messages',
          value: {
            messaging_product: 'whatsapp',
            metadata: { phone_number_id: phoneNumberId },
            contacts: [{ wa_id: '33612345678' }],
            messages,
          },
        },
      ],
    },
  ],
});

/** The strategy over a fake client, with what the handlers received. */
function strategyWithHandlers() {
  const sent: WhatsAppOutgoingMessage[] = [];
  const client = {
    sendMessage: async (message: WhatsAppOutgoingMessage) => {
      sent.push(message);
      return 'wamid.sent';
    },
  } as unknown as WhatsAppClient;
  const strategy = new WhatsAppStrategy(client, {
    phoneNumberId: OUR_NUMBER_ID,
  } as WhatsAppConfig);
  const messages: IncomingMessage[] = [];
  const clicks: ButtonClick[] = [];
  strategy.listen(async (message) => {
    messages.push(message);
  });
  strategy.listenToClicks(async (click) => {
    clicks.push(click);
  });
  return { strategy, messages, clicks, sent };
}

describe('WhatsAppStrategy', () => {
  describe('receiving', () => {
    it('reads a text message', () => {
      const { strategy, messages } = strategyWithHandlers();

      strategy.receive(
        notificationOf([
          {
            from: '33612345678',
            id: 'wamid.1',
            type: 'text',
            text: { body: 'résumé' },
          },
        ]),
      );

      expect(messages).toEqual([
        {
          channel: 'WHATSAPP',
          senderId: '33612345678',
          messageId: 'wamid.1',
          text: 'résumé',
          attachments: [],
        },
      ]);
    });

    it('reads a document, its caption as the text', () => {
      const { strategy, messages } = strategyWithHandlers();

      strategy.receive(
        notificationOf([
          {
            from: '33612345678',
            id: 'wamid.2',
            type: 'document',
            document: {
              id: 'media-1',
              mime_type: 'application/pdf',
              filename: 'easyjet.pdf',
              caption: 'flight',
            },
          },
        ]),
      );

      expect(messages).toEqual([
        {
          channel: 'WHATSAPP',
          senderId: '33612345678',
          messageId: 'wamid.2',
          text: 'flight',
          attachments: [
            {
              ref: 'media-1',
              contentType: 'application/pdf',
              filename: 'easyjet.pdf',
            },
          ],
        },
      ]);
    });

    it('reads a photo, which has no file name', () => {
      const { strategy, messages } = strategyWithHandlers();

      strategy.receive(
        notificationOf([
          {
            from: '33612345678',
            id: 'wamid.3',
            type: 'image',
            image: { id: 'media-2', mime_type: 'image/jpeg' },
          },
        ]),
      );

      expect(messages[0]?.attachments).toEqual([
        { ref: 'media-2', contentType: 'image/jpeg', filename: null },
      ]);
      expect(messages[0]?.text).toBeNull();
    });

    it('reads a click on our button, on the message carrying it', () => {
      const { strategy, messages, clicks } = strategyWithHandlers();

      strategy.receive(
        notificationOf([
          {
            from: '33612345678',
            id: 'wamid.4',
            type: 'interactive',
            context: { from: '15559414073', id: 'wamid.recap' },
            interactive: {
              type: 'button_reply',
              button_reply: { id: 'ticket:validate:t1', title: 'Valider' },
            },
          },
        ]),
      );

      expect(clicks).toEqual([
        {
          channel: 'WHATSAPP',
          senderId: '33612345678',
          messageId: 'wamid.recap',
          buttonId: 'ticket:validate:t1',
        },
      ]);
      expect(messages).toEqual([]);
    });

    it.each([
      [
        "the user's reaction",
        notificationOf([
          {
            from: '33612345678',
            id: 'wamid.5',
            type: 'reaction',
            reaction: { message_id: 'wamid.recap', emoji: '👍' },
          },
        ]),
      ],
      [
        'a message to another number of the app',
        notificationOf(
          [
            {
              from: '33612345678',
              id: 'wamid.6',
              type: 'text',
              text: { body: 'hi' },
            },
          ],
          '9999',
        ),
      ],
      ['an unreadable notification', { object: 'page', entry: [] }],
    ])('ignores %s', (_case, notification) => {
      const { strategy, messages, clicks } = strategyWithHandlers();

      strategy.receive(notification);

      expect(messages).toEqual([]);
      expect(clicks).toEqual([]);
    });
  });

  it('sends the buttons without their style', async () => {
    const { strategy, sent } = strategyWithHandlers();

    const sentMessageId = await strategy.send({
      recipientId: '33612345678',
      text: '🧾 Nouveau justificatif',
      replyToMessageId: 'wamid.1',
      buttons: [
        { id: 'ticket:validate:t1', label: 'Valider', style: 'success' },
      ],
    });

    expect(sent).toEqual([
      {
        to: '33612345678',
        text: '🧾 Nouveau justificatif',
        replyToMessageId: 'wamid.1',
        buttons: [{ id: 'ticket:validate:t1', label: 'Valider' }],
      },
    ]);
    expect(sentMessageId).toBe('wamid.sent');
  });
});
