import type { CompanyRepository } from '../../companies/index.js';
import type {
  IncomingMessage,
  MessagingGateway,
} from '../../messaging/index.js';
import type { User, UserMessagesService } from '../../users/index.js';
import type { SourceMessage } from '../models/source-message.js';
import type {
  IncomingDocument,
  ReceiveTicketService,
} from '../services/receive-ticket.service.js';
import type { SendSummaryService } from '../services/send-summary.service.js';
import type { TicketNotifierService } from '../services/ticket-notifier.service.js';
import { TicketMessageHandler } from './ticket-message.handler.js';

const alice: User = {
  id: 'u1',
  companyId: 'c1',
  channel: 'DISCORD',
  externalId: 'alice',
  language: 'en',
};

/** `isPennylaneConnected`: whether alice's company has connected Pennylane. */
function setup(isPennylaneConnected = true) {
  const downloads: string[] = [];
  const received: {
    sender: User;
    document: IncomingDocument;
    file: unknown;
  }[] = [];
  const requests: {
    source: SourceMessage;
    sender: User;
    fileCount: number;
  }[] = [];
  const unsupported: SourceMessage[] = [];
  const summaries: { sender: User; command: SourceMessage }[] = [];

  const userMessages = {
    onUserMessage: () => {},
  } as unknown as UserMessagesService;

  const messaging = {
    download: async (_channel: string, attachment: { ref: string }) => {
      downloads.push(attachment.ref);
      return Buffer.from('file');
    },
  } as unknown as MessagingGateway;

  const receiveTicket = {
    receive: async (sender: User, document: IncomingDocument) => {
      received.push({ sender, document, file: await document.downloadFile() });
      return null;
    },
  } as unknown as ReceiveTicketService;

  const notifier = {
    askOneReceiptPerMessage: async (
      source: SourceMessage,
      sender: User,
      fileCount: number,
    ) => {
      requests.push({ source, sender, fileCount });
    },
    askSupportedFile: async (source: SourceMessage) => {
      unsupported.push(source);
    },
  } as unknown as TicketNotifierService;

  const sendSummary = {
    send: async (sender: User, command: SourceMessage) => {
      summaries.push({ sender, command });
    },
  } as unknown as SendSummaryService;

  const companies = {
    hasPennylaneToken: async () => isPennylaneConnected,
  } as unknown as CompanyRepository;

  return {
    handler: new TicketMessageHandler(
      userMessages,
      messaging,
      receiveTicket,
      sendSummary,
      notifier,
      companies,
    ),
    downloads,
    received,
    requests,
    unsupported,
    summaries,
  };
}

const message = (
  attachments: IncomingMessage['attachments'],
  text: string | null = 'lunch',
): IncomingMessage => ({
  channel: 'DISCORD',
  senderId: 'alice',
  messageId: 'm1',
  text,
  attachments,
});

const pdf = {
  ref: 'receipt',
  contentType: 'application/pdf',
  filename: 'r.pdf',
};
const photo = { ref: 'photo', contentType: 'image/jpeg', filename: null };
const notes = {
  ref: 'notes',
  contentType: 'text/plain',
  filename: 'notes.txt',
};

describe('TicketMessageHandler', () => {
  it("turns the receipt of a message into the sender's incoming document", async () => {
    const { handler, downloads, received, requests, unsupported } = setup();

    await handler.handle(message([pdf]), alice);

    expect(downloads).toEqual(['receipt']);
    expect(received).toHaveLength(1);
    expect(received[0].sender).toBe(alice);
    expect(received[0].document).toMatchObject({
      source: { channel: 'DISCORD', messageId: 'm1' },
      caption: 'lunch',
    });
    expect(received[0].file).toMatchObject({
      mimeType: 'application/pdf',
      filename: 'r.pdf',
    });
    expect(requests).toEqual([]);
    expect(unsupported).toEqual([]);
  });

  it.each([
    ['two receipts', [pdf, photo]],
    ['a receipt and another file', [notes, pdf]],
  ])(
    'processes nothing of several files (%s) and asks for one receipt per message',
    async (_case, attachments) => {
      const { handler, downloads, received, requests } = setup();

      await handler.handle(message(attachments), alice);

      expect(downloads).toEqual([]);
      expect(received).toEqual([]);
      expect(requests).toEqual([
        {
          source: expect.objectContaining({ messageId: 'm1' }),
          sender: alice,
          fileCount: 2,
        },
      ]);
    },
  );

  it.each([
    ['a photo the AI or Pennylane cannot read', 'image/heic'],
    ['a TIFF, accepted by Pennylane but not read by the AI', 'image/tiff'],
    ['a text file', 'text/plain'],
    ['a file without a type', null],
  ])('refuses %s, before reading it', async (_case, contentType) => {
    const { handler, downloads, received, unsupported } = setup();

    await handler.handle(
      message([{ ref: 'file', contentType, filename: null }]),
      alice,
    );

    expect(downloads).toEqual([]);
    expect(received).toEqual([]);
    expect(unsupported).toEqual([{ channel: 'DISCORD', messageId: 'm1' }]);
  });

  it.each(['summary', '  Summary ', 'SUMMARY'])(
    'sends the summary on the command %o',
    async (text) => {
      const { handler, summaries } = setup();

      await handler.handle(message([], text), alice);

      expect(summaries).toEqual([
        {
          sender: alice,
          command: expect.objectContaining({
            channel: 'DISCORD',
            messageId: 'm1',
          }),
        },
      ]);
    },
  );

  it('ignores the command before the company connects Pennylane (a trial)', async () => {
    const { handler, summaries } = setup(false);

    await handler.handle(message([], 'summary'), alice);

    expect(summaries).toEqual([]);
  });

  it.each(['lunch', 'my summary please', null])(
    'ignores another message without a file: %o',
    async (text) => {
      const { handler, downloads, requests, unsupported, summaries } = setup();

      await handler.handle(message([], text), alice);

      expect(downloads).toEqual([]);
      expect(requests).toEqual([]);
      expect(unsupported).toEqual([]);
      expect(summaries).toEqual([]);
    },
  );

  it('reads a receipt sent with the text "summary" as a receipt', async () => {
    const { handler, received, summaries } = setup();

    await handler.handle(message([pdf], 'summary'), alice);

    expect(received).toHaveLength(1);
    expect(summaries).toEqual([]);
  });
});
