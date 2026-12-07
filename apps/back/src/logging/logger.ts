// the only place that may import Nest's Logger: everything else uses this one
// oxlint-disable-next-line no-restricted-imports
import { Logger as NestLogger } from '@nestjs/common';

/** What an error says in a log: safe, with no personal data. */
export interface ErrorLog {
  /** the class name (`DiscordUnreachableError`): what failed */
  name: string;
  /** a fixed text */
  message: string;
  /** what the error adds, e.g. the channel, or Pennylane's reason */
  payload?: Record<string, unknown>;
}

/**
 * An error the code expects (an app down, a user unreachable), which says
 * what failed in its log. A bug never implements it.
 */
export interface LoggableError extends Error {
  toLog(): ErrorLog;
}

export function isLoggableError(error: unknown): error is LoggableError {
  return (
    error instanceof Error &&
    typeof (error as Partial<LoggableError>).toLog === 'function'
  );
}

/**
 * The app's logger: Nest's (`new Logger(MyClass.name)`, written by AppLogger),
 * plus `failure`. Import it from the logging module, never from Nest. Its
 * output is set on Nest's Logger (`app.useLogger` in main.ts): calling the
 * static `overrideLogger` on this subclass would not reach the instances.
 */
export class Logger extends NestLogger {
  /**
   * A failure the flow goes on after: a LoggableError (expected) as a
   * warning with what it says (`error`), anything else as an incident (an
   * error log, with its stack). `payload`: where the flow was (a ticket id,
   * a duration…).
   */
  failure(
    message: string,
    event: string,
    error: unknown,
    payload: Record<string, unknown> = {},
  ): void {
    if (isLoggableError(error)) {
      this.warn(message, { event, error: error.toLog(), ...payload });
    } else {
      this.error(message, error, { event, ...payload });
    }
  }
}
