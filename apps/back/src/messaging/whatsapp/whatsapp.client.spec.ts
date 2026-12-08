import { WhatsAppClient } from './whatsapp.client.js';
import type { WhatsAppConfig } from './whatsapp.config.js';
import {
  WhatsAppNotFoundError,
  WhatsAppRateLimitedError,
  WhatsAppRejectedError,
  WhatsAppUnavailableError,
  WhatsAppUnreachableError,
} from './whatsapp.errors.js';

const client = new WhatsAppClient({
  accessToken: 'a-token',
  phoneNumberId: '1234',
} as WhatsAppConfig);

/** Graph API's answer to a failed call. */
const graphError = (status: number, code: number, subcode?: number) =>
  Response.json(
    {
      error: {
        message: 'Meta says +33612345678',
        code,
        error_subcode: subcode,
      },
    },
    { status },
  );

const connectionReset = new TypeError('fetch failed', {
  cause: Object.assign(new Error('connect'), { code: 'ECONNRESET' }),
});

/** Stubs fetch with `answer`, and records the calls. */
function stubFetch(answer: () => Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return answer();
  });
  return calls;
}

const send = () => client.sendMessage({ to: '33612345678', text: 'hi' });

describe('WhatsAppClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends a recap with its buttons, as a reply', async () => {
    const calls = stubFetch(async () =>
      Response.json({ messages: [{ id: 'wamid.sent' }] }),
    );

    const sentMessageId = await client.sendMessage({
      to: '33612345678',
      text: '🧾 Nouveau justificatif',
      replyToMessageId: 'wamid.1',
      buttons: [{ id: 'ticket:validate:t1', label: 'Valider' }],
    });

    expect(sentMessageId).toBe('wamid.sent');
    expect(calls[0]?.url).toBe(
      'https://graph.facebook.com/v25.0/1234/messages',
    );
    expect(calls[0]?.init.headers).toMatchObject({
      Authorization: 'Bearer a-token',
    });
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual({
      messaging_product: 'whatsapp',
      to: '33612345678',
      context: { message_id: 'wamid.1' },
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: '🧾 Nouveau justificatif' },
        action: {
          buttons: [
            {
              type: 'reply',
              reply: { id: 'ticket:validate:t1', title: 'Valider' },
            },
          ],
        },
      },
    });
  });

  it('removes our reaction with an empty emoji', async () => {
    const calls = stubFetch(async () => Response.json({ messages: [] }));

    await client.react('33612345678', 'wamid.1', null);

    expect(JSON.parse(calls[0]?.init.body as string)).toMatchObject({
      type: 'reaction',
      reaction: { message_id: 'wamid.1', emoji: '' },
    });
  });

  it('downloads a file from the URL of its media id, with our token', async () => {
    const calls = stubFetch(async () =>
      calls.length === 1
        ? Response.json({ url: 'https://lookaside.fbsbx.com/media-1' })
        : new Response('%PDF'),
    );

    const file = await client.download('media-1');

    expect(file.toString()).toBe('%PDF');
    expect(calls.map((call) => call.url)).toEqual([
      'https://graph.facebook.com/v25.0/media-1',
      'https://lookaside.fbsbx.com/media-1',
    ]);
    expect(calls[1]?.init.headers).toEqual({
      Authorization: 'Bearer a-token',
    });
  });

  describe('errors', () => {
    it.each([
      [
        'outside the 24 h window (131047)',
        graphError(400, 131047),
        WhatsAppUnreachableError,
      ],
      [
        'not in the allowed list (131030)',
        graphError(400, 131030),
        WhatsAppUnreachableError,
      ],
      [
        'a rate limit (130429)',
        graphError(400, 130429),
        WhatsAppRateLimitedError,
      ],
      [
        'WhatsApp down (131016)',
        graphError(503, 131016),
        WhatsAppUnavailableError,
      ],
      [
        'an invalid parameter (100)',
        graphError(400, 100),
        WhatsAppRejectedError,
      ],
      ['an expired token (190)', graphError(401, 190), WhatsAppRejectedError],
      [
        'an HTTP 502 without a body',
        new Response(null, { status: 502 }),
        WhatsAppUnavailableError,
      ],
    ])(
      'turns %s into its WhatsApp error',
      async (_case, answer, errorClass) => {
        stubFetch(async () => answer);

        await expect(send()).rejects.toMatchObject({
          constructor: errorClass,
          channel: 'WHATSAPP',
        });
      },
    );

    it("never logs Meta's text: it may echo the phone number", async () => {
      stubFetch(async () => graphError(400, 131047));

      const failure = (await send().catch(
        (error: unknown) => error,
      )) as WhatsAppUnreachableError;

      expect(failure.toLog()).toEqual({
        name: 'WhatsAppUnreachableError',
        message: 'User unreachable on the messaging app',
        details: { channel: 'WHATSAPP' },
      });
    });

    it('reads a failed connection as WhatsApp unavailable', async () => {
      stubFetch(async () => {
        throw connectionReset;
      });

      await expect(send()).rejects.toBeInstanceOf(WhatsAppUnavailableError);
    });

    it.each([
      ['an unknown media id (100/33)', graphError(400, 100, 33)],
      ['an expired file URL (HTTP 404)', null],
    ])('reads %s as not found', async (_case, mediaAnswer) => {
      const calls = stubFetch(
        async () =>
          mediaAnswer ??
          (calls.length === 1
            ? Response.json({ url: 'https://lookaside.fbsbx.com/media-1' })
            : new Response(null, { status: 404 })),
      );

      await expect(client.download('media-1')).rejects.toBeInstanceOf(
        WhatsAppNotFoundError,
      );
    });
  });
});
