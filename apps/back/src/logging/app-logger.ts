import { ConsoleLogger, type LogLevel } from '@nestjs/common';
import { currentLogContext } from './log-context.js';
import { isLoggableError } from './logger.js';

/** `pretty`: Nest's readable format. `json`: one JSON object per line, for Loki. */
export type LogFormat = 'pretty' | 'json';

/**
 * Fields masked in every log, at any depth, even if a whole object is logged
 * by mistake. String messages are not masked: never put these values in a
 * message text.
 */
export const REDACTED_FIELDS = [
  'externalId', // phone number on WhatsApp
  'senderId',
  'recipientId',
  'phoneNumber',
  'token',
  'authorization',
  'apiKey',
  'apiToken',
  'data', // file contents
];

/** The event of a log written by Nest itself (startup, routes), not by us. */
export const NEST_EVENT = 'nest.log';

/**
 * The app logger, on stdout, in one of two formats (JSON in production):
 * - `pretty`: Nest's readable format, with the event and payload only;
 * - `json`: one JSON object per line for Loki/Grafana (read from the container
 *   logs by Grafana Alloy or Promtail), always the same 8 keys (decision
 *   026): `level` ("info" for Nest's "log"), `pid`, `timestamp`, `message`,
 *   `context` (Nest's: the class), `flow` (the log context: `type`,
 *   `userId`, `ticketId`…, `{}` outside a flow), `event`, `payload` (the
 *   details, with `error`).
 *
 * Classes use `new Logger(MyClass.name)` (the logging module's Logger).
 * Level threshold: the `NEST_LOG_LEVEL` env var (e.g. `>=log`).
 */
export class AppLogger extends ConsoleLogger {
  private readonly json: boolean;

  constructor(format: LogFormat = 'pretty') {
    const json = format === 'json';
    super({ json, flattenParams: json, redact: REDACTED_FIELDS });
    this.json = json;
  }

  protected printMessages(
    messages: unknown[],
    context?: string,
    logLevel?: LogLevel,
    writeStreamType?: 'stdout' | 'stderr',
    errorStack?: unknown,
    params?: Record<string, any>,
  ): void {
    const { event = NEST_EVENT, payload = {}, ...others } = params ?? {};
    if (!this.json) {
      // readable: the event and payload as passed, but an expected error as
      // what it says (toLog), the same as in JSON: a stack only for a bug
      const { error } = payload as { error?: unknown };
      super.printMessages(
        messages,
        context,
        logLevel,
        writeStreamType,
        errorStack,
        isLoggableError(error)
          ? { ...params, payload: { ...payload, error: error.toLog() } }
          : params,
      );
      return;
    }
    // A field passed outside `event` and `payload` (a direct call to Nest's
    // logger) goes into the payload: the root never changes. The error is
    // serialized before the redaction (in super), which then masks it too.
    const { error, ...fields } = { ...others, ...payload };
    super.printMessages(
      messages,
      context,
      logLevel,
      writeStreamType,
      errorStack,
      {
        event,
        payload:
          error === undefined
            ? fields
            : { ...fields, error: this.toLog(error) },
      },
    );
  }

  /**
   * An error in a log: what a LoggableError says (`toLog`); anything else (a
   * bug), as Nest serializes it: name, message, stack, its code (a Node
   * error's `ECONNREFUSED`), its cause.
   */
  private toLog(error: unknown): unknown {
    if (isLoggableError(error)) return error.toLog();
    if (error instanceof Error) return this.serializeError(error);
    return { name: typeof error, message: String(error) };
  }

  /**
   * The JSON object of a log, always the same keys, in this order. Nest's
   * "log" level becomes "info" (Loki and Grafana expect it); an error Nest
   * logs itself (its `error` or `stack`) goes into the payload.
   */
  protected getJsonLogObject(
    ...args: Parameters<ConsoleLogger['getJsonLogObject']>
  ): ReturnType<ConsoleLogger['getJsonLogObject']> {
    const nestObject = super.getJsonLogObject(...args) as Record<
      string,
      unknown
    >;
    const { error, stack } = nestObject;
    const nestError = error ?? (stack === undefined ? undefined : { stack });
    const payload = nestObject.payload as Record<string, unknown>;
    return {
      level: nestObject.level === 'log' ? 'info' : nestObject.level,
      pid: nestObject.pid,
      timestamp: nestObject.timestamp,
      message: nestObject.message,
      context: nestObject.context ?? null,
      // printed synchronously, in the flow that logs
      flow: currentLogContext() ?? {},
      event: nestObject.event,
      payload:
        nestError === undefined ? payload : { ...payload, error: nestError },
    } as unknown as ReturnType<ConsoleLogger['getJsonLogObject']>;
  }
}
