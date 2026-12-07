// the only place that may import Nest's Logger: everything else uses this one
// oxlint-disable-next-line no-restricted-imports
import { Logger as NestLogger } from '@nestjs/common';

/** What an expected error says in a log: safe, with no personal data. */
export interface ErrorLog {
  /** the class name (`DiscordUnreachableError`): what failed */
  name: string;
  /** a fixed text */
  message: string;
  /** the error's code, when it has one (`PENNYLANE_UNAVAILABLE`) */
  code?: string;
  /** what the error adds, e.g. the channel, or what Pennylane said */
  details?: Record<string, unknown>;
}

/**
 * An error the code expects (an app down, a user unreachable), which says
 * what failed in its log. A bug never implements it.
 */
export interface LoggableError extends Error {
  toLog(): ErrorLog;
}

/** An interface does not exist at runtime: a LoggableError is known by its `toLog`. */
export function isLoggableError(error: unknown): error is LoggableError {
  return (
    error instanceof Error &&
    typeof (error as Partial<LoggableError>).toLog === 'function'
  );
}

/** The details of a log: the event's own fields. */
type LogPayload = Record<string, unknown>;

/**
 * The app's logger: every log is a message (for humans), an event (what
 * happened, `domain.object.action`) and an optional payload (its details,
 * documented next to the event; an error under `error`, never a field of
 * the log context). AppLogger writes it (decision 026). Wraps Nest's
 * logger, so its output is the one set in main.ts (`app.useLogger`); import
 * it from the logging module, never Nest's.
 */
export class Logger {
  private readonly nestLogger: NestLogger;

  /** `context`: the class that logs (`MyService.name`). */
  constructor(context: string) {
    this.nestLogger = new NestLogger(context);
  }

  debug(message: string, event: string, payload: LogPayload = {}): void {
    this.nestLogger.debug(message, { event, payload });
  }

  log(message: string, event: string, payload: LogPayload = {}): void {
    this.nestLogger.log(message, { event, payload });
  }

  warn(message: string, event: string, payload: LogPayload = {}): void {
    this.nestLogger.warn(message, { event, payload });
  }

  /** An incident: something is broken (a bug, an error not expected). */
  error(message: string, event: string, payload: LogPayload = {}): void {
    this.nestLogger.error(message, { event, payload });
  }

  /**
   * A failure the flow goes on after: a LoggableError (expected) as a
   * warning, anything else as an incident. `payload`: where the flow was (a
   * duration…).
   */
  failure(
    message: string,
    event: string,
    error: unknown,
    payload: LogPayload = {},
  ): void {
    if (isLoggableError(error)) {
      this.warn(message, event, { ...payload, error });
    } else {
      this.error(message, event, { ...payload, error });
    }
  }
}
