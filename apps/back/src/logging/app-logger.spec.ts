import { stripVTControlCharacters } from 'node:util';
// Nest's own Logger: AppLogger is installed on it, as app.useLogger does
// oxlint-disable-next-line no-restricted-imports
import { Logger as NestLogger } from '@nestjs/common';
import { type ErrorLog, Logger } from './logger.js';
import { AppLogger, NEST_EVENT } from './app-logger.js';
import {
  assignLogContext,
  type MessageFlow,
  runInChildLogContext,
  runInLogContext,
} from './log-context.js';
import type { LogFormat } from './app-logger.js';

/** Runs `fn` with AppLogger as the Nest logger and returns what it printed. */
async function captureLogs(
  format: LogFormat,
  fn: () => Promise<void> | void,
): Promise<string> {
  const output: string[] = [];
  const stdout = process.stdout.write;
  const stderr = process.stderr.write;
  const capture = (chunk: unknown) => {
    output.push(String(chunk));
    return true;
  };
  process.stdout.write = capture as typeof process.stdout.write;
  process.stderr.write = capture as typeof process.stderr.write;
  const previousLevel = process.env.NEST_LOG_LEVEL;
  process.env.NEST_LOG_LEVEL = '>=debug';
  NestLogger.overrideLogger(new AppLogger(format));
  try {
    await fn();
  } finally {
    process.stdout.write = stdout;
    process.stderr.write = stderr;
    process.env.NEST_LOG_LEVEL = previousLevel;
    NestLogger.overrideLogger(false);
  }
  // strip ANSI colors: Nest colors the console when the terminal supports it
  return stripVTControlCharacters(output.join(''));
}

async function captureJsonLogs(fn: () => Promise<void> | void) {
  const output = await captureLogs('json', fn);
  return output
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

const logger = new Logger('Probe');

class AppDownError extends Error {
  toLog(): ErrorLog {
    return {
      name: 'AppDownError',
      message: 'App down',
      code: 'APP_DOWN',
      details: { status: 503 },
    };
  }
}
const message: MessageFlow = {
  type: 'message',
  channel: 'DISCORD',
  messageId: 'm1',
};

describe('AppLogger', () => {
  describe('pretty format', () => {
    it("uses Nest's readable format with the event and payload only", async () => {
      const output = await captureLogs('pretty', () =>
        runInLogContext(message, async () => {
          assignLogContext({ ticketId: 't1' });
          logger.log('Ticket created', 'ticket.created', { sizeBytes: 42 });
        }),
      );

      expect(output).toContain('LOG [Probe] Ticket created');
      expect(output).toContain("event: 'ticket.created'");
      expect(output).toContain('sizeBytes: 42');
      expect(output).not.toContain('t1'); // context fields: JSON only
      expect(output).not.toMatch(/^\{/);
    });

    it('masks personal identifiers too', async () => {
      const output = await captureLogs('pretty', () =>
        logger.log('Oops', 'x.oops', { senderId: '33612345678' }),
      );

      expect(output).not.toContain('33612345678');
    });

    it('writes an expected error as its toLog, without its stack', async () => {
      const output = await captureLogs('pretty', () =>
        logger.warn('Pennylane down', 'x.down', { error: new AppDownError() }),
      );

      expect(output).toContain("code: 'APP_DOWN'");
      expect(output).not.toContain('at ');
    });

    it('writes a bug with its stack', async () => {
      const output = await captureLogs('pretty', () =>
        logger.error('Bug', 'x.bug', { error: new TypeError('undefined') }),
      );

      expect(output).toContain('TypeError: undefined');
      expect(output).toContain('app-logger.spec.ts');
    });
  });

  describe('json format', () => {
    it('prints one JSON object per log, always the same 8 keys, "info" as level', async () => {
      const [log] = await captureJsonLogs(() =>
        logger.log('Ticket created', 'ticket.created', { sizeBytes: 42 }),
      );

      expect(Object.keys(log)).toEqual([
        'level',
        'pid',
        'timestamp',
        'message',
        'context',
        'flow',
        'event',
        'payload',
      ]);
      expect(log).toMatchObject({
        level: 'info',
        message: 'Ticket created',
        context: 'Probe',
        event: 'ticket.created',
        payload: { sizeBytes: 42 },
      });
    });

    it('has an empty flow outside a flow, and an empty payload without details', async () => {
      const [log] = await captureJsonLogs(() =>
        logger.log('Validation requested', 'ticket.validation.requested'),
      );

      expect(log).toMatchObject({ flow: {}, payload: {} });
    });

    it('puts the fields of the current log context in `flow`, across awaits', async () => {
      const [log] = await captureJsonLogs(() =>
        runInLogContext(message, async () => {
          assignLogContext({ ticketId: 't1' });
          await Promise.resolve();
          logger.log('Ticket created', 'ticket.created');
        }),
      );

      expect(log).toMatchObject({
        flow: {
          type: 'message',
          channel: 'DISCORD',
          messageId: 'm1',
          ticketId: 't1',
        },
        event: 'ticket.created',
      });
    });

    it('adds fields to the logs of a child context only', async () => {
      const logs = await captureJsonLogs(() =>
        runInLogContext(message, async () => {
          await runInChildLogContext({ ticketId: 't1' }, async () => {
            logger.log('Ticket matched', 'ticket.match.succeeded');
          });
          logger.log('Bank matching done', 'ticket.match.summary');
        }),
      );

      expect(logs.map((log) => log.flow)).toEqual([
        { ...message, ticketId: 't1' },
        message,
      ]);
    });

    it("keeps a field passed to Nest's logger directly in the payload: the root never changes", async () => {
      const [log] = await captureJsonLogs(() =>
        runInLogContext(message, async () => {
          new NestLogger('Probe').log('Direct', { channel: 'WHATSAPP' });
        }),
      );

      expect(log).toMatchObject({
        flow: { channel: 'DISCORD' },
        event: NEST_EVENT,
        payload: { channel: 'WHATSAPP' },
      });
    });

    it('masks personal identifiers and file contents, even nested', async () => {
      const [log] = await captureJsonLogs(() =>
        logger.log('Oops', 'x.oops', {
          senderId: '33612345678',
          message: { externalId: '33612345678' },
          file: { data: 'binary' },
        }),
      );
      const line = JSON.stringify(log);

      expect(line).not.toContain('33612345678');
      expect(line).not.toContain('binary');
      expect(log.payload).toMatchObject({ senderId: '[REDACTED]' });
    });

    it('serializes an error into the payload', async () => {
      const [log] = await captureJsonLogs(() =>
        logger.error(
          'Message handler failed',
          'messaging.message.handler_failed',
          { error: new Error('boom') },
        ),
      );

      expect(log).toMatchObject({
        level: 'error',
        event: 'messaging.message.handler_failed',
        payload: { error: { name: 'Error', message: 'boom' } },
      });
      expect(log).not.toHaveProperty('error');
    });

    it('writes what an expected error says (its toLog), without its stack', async () => {
      const [log] = await captureJsonLogs(() =>
        logger.failure('Reply not sent', 'x.not_sent', new AppDownError()),
      );

      expect(log).toMatchObject({
        level: 'warn',
        payload: {
          error: {
            name: 'AppDownError',
            message: 'App down',
            code: 'APP_DOWN',
            details: { status: 503 },
          },
        },
      });
      expect(JSON.stringify(log)).not.toContain('at ');
    });

    it('writes a bug with its stack, its code and its cause, as Nest serializes it', async () => {
      const bug = new TypeError('Cannot read properties of undefined', {
        cause: Object.assign(new Error('connect ECONNREFUSED'), {
          code: 'ECONNREFUSED',
        }),
      });

      const [log] = await captureJsonLogs(() =>
        logger.failure('Reply not sent', 'x.not_sent', bug),
      );

      expect(log).toMatchObject({
        level: 'error',
        payload: {
          error: {
            name: 'TypeError',
            message: 'Cannot read properties of undefined',
            stack: bug.stack,
            cause: { name: 'Error', code: 'ECONNREFUSED' },
          },
        },
      });
    });

    it('moves an error Nest logs itself into the payload', async () => {
      const [log] = await captureJsonLogs(() =>
        new NestLogger('NestFactory').error(
          'Boot failed',
          'Error: boom\n    at x',
        ),
      );

      expect(log).toMatchObject({
        level: 'error',
        context: 'NestFactory',
        event: NEST_EVENT,
        payload: { error: { stack: 'Error: boom\n    at x' } },
      });
      expect(log).not.toHaveProperty('stack');
    });
  });
});
