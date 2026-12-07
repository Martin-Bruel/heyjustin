import {
  DiscordAPIError,
  HTTPError,
  RateLimitError,
  RESTJSONErrorCodes,
} from 'discord.js';
import { DiscordClient } from './discord.client.js';
import type { DiscordConfig } from './discord.config.js';
import {
  DiscordNotFoundError,
  DiscordRateLimitedError,
  DiscordRejectedError,
  DiscordUnavailableError,
  DiscordUnreachableError,
} from './discord.errors.js';

const noBody = { body: undefined, files: undefined };
const apiError = (code: number, status: number) =>
  new DiscordAPIError(
    { code, message: 'Discord says' },
    code,
    status,
    'POST',
    '/channels/1/messages',
    noBody,
  );
const rateLimit = new RateLimitError({
  timeToReset: 1000,
  limit: 5,
  method: 'POST',
  hash: 'h',
  url: '/channels/1/messages',
  route: '/channels/:id/messages',
  majorParameter: '1',
  global: false,
  retryAfter: 1000,
  sublimitTimeout: 0,
  scope: 'user',
});
const discordDown = new HTTPError(503, 'Unavailable', 'POST', '/x', noBody);
const connectionReset = new TypeError('fetch failed', {
  cause: Object.assign(new Error('connect'), { code: 'ECONNRESET' }),
});

/** The client, discord.js answering every DM call with `error`. */
function clientFailingWith(error: unknown) {
  const fail = async () => {
    throw error;
  };
  const dmChannel = {
    send: fail,
    sendTyping: fail,
    messages: { fetch: fail },
  };
  const client = new DiscordClient({ botToken: 'x' } as DiscordConfig);
  // the discord.js client is the edge: replaced by a fake answering errors
  Object.defineProperty(client, 'client', {
    value: {
      user: { id: 'bot' },
      users: { fetch: async () => ({ createDM: async () => dmChannel }) },
    },
  });
  return client;
}

const send = (client: DiscordClient) =>
  client.sendDirectMessage({ userId: 'alice', content: 'hi' });
const react = (client: DiscordClient) =>
  client.replaceOwnReaction('alice', 'm1', '📥');

describe('DiscordClient errors', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('sending a DM', () => {
    it.each([
      [
        'DMs closed or the bot blocked (50007)',
        apiError(RESTJSONErrorCodes.CannotSendMessagesToThisUser, 403),
        DiscordUnreachableError,
      ],
      [
        'an unknown user (10013)',
        apiError(RESTJSONErrorCodes.UnknownUser, 404),
        DiscordUnreachableError,
      ],
      [
        'a message Discord refuses (50035)',
        apiError(RESTJSONErrorCodes.InvalidFormBodyOrContentType, 400),
        DiscordRejectedError,
      ],
      ['a rate limit', rateLimit, DiscordRateLimitedError],
      ['Discord down (HTTP 503)', discordDown, DiscordUnavailableError],
      ['a connection reset', connectionReset, DiscordUnavailableError],
    ])('turns %s into its Discord error', async (_case, error, errorClass) => {
      await expect(send(clientFailingWith(error))).rejects.toMatchObject({
        constructor: errorClass,
        channel: 'DISCORD',
      });
    });

    it("never logs Discord's text", async () => {
      const failure = (await send(
        clientFailingWith(
          apiError(RESTJSONErrorCodes.CannotSendMessagesToThisUser, 403),
        ),
      ).catch((error: unknown) => error)) as DiscordUnreachableError;

      expect(failure.toLog()).toEqual({
        name: 'DiscordUnreachableError',
        message: 'User unreachable on the messaging app',
        payload: { channel: 'DISCORD' },
      });
      expect(failure.message).not.toContain('Discord says');
    });

    it('lets any other error through as is: a bug, not Discord', async () => {
      const bug = new TypeError('Cannot read properties of undefined');

      await expect(send(clientFailingWith(bug))).rejects.toBe(bug);
    });
  });

  describe('reacting', () => {
    it.each([
      [
        'a deleted message (10008)',
        apiError(RESTJSONErrorCodes.UnknownMessage, 404),
        DiscordNotFoundError,
      ],
      [
        'a user who blocked the bot (90001)',
        apiError(RESTJSONErrorCodes.ReactionWasBlocked, 403),
        DiscordUnreachableError,
      ],
      [
        'an unknown emoji (10014)',
        apiError(RESTJSONErrorCodes.UnknownEmoji, 400),
        DiscordRejectedError,
      ],
      ['Discord down (HTTP 503)', discordDown, DiscordUnavailableError],
    ])('turns %s into its Discord error', async (_case, error, errorClass) => {
      await expect(react(clientFailingWith(error))).rejects.toBeInstanceOf(
        errorClass,
      );
    });
  });

  it('turns a user unreachable for "is typing…" into its Discord error', async () => {
    await expect(
      clientFailingWith(
        apiError(RESTJSONErrorCodes.CannotSendMessagesToThisUser, 403),
      ).keepTyping('alice', new AbortController().signal),
    ).rejects.toBeInstanceOf(DiscordUnreachableError);
  });

  describe('downloading a file', () => {
    const download = (answer: () => Promise<Response>) => {
      vi.stubGlobal('fetch', answer);
      return clientFailingWith(null).download('https://cdn/r.pdf');
    };

    it.each([
      [404, DiscordNotFoundError],
      [403, DiscordNotFoundError],
      [429, DiscordRateLimitedError],
      [502, DiscordUnavailableError],
      [400, DiscordRejectedError],
    ])('reads HTTP %s as its Discord error', async (status, errorClass) => {
      await expect(
        download(async () => new Response(null, { status })),
      ).rejects.toBeInstanceOf(errorClass);
    });

    it('reads a failed connection as Discord unavailable', async () => {
      await expect(
        download(async () => {
          throw connectionReset;
        }),
      ).rejects.toBeInstanceOf(DiscordUnavailableError);
    });
  });
});
