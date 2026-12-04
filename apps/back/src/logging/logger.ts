// the only place that may import Nest's Logger: everything else uses this one
// oxlint-disable-next-line no-restricted-imports
import { Logger as NestLogger } from '@nestjs/common';

/**
 * An error that says what failed in fields safe to log, with no personal
 * data (`PennylaneApiError`, `MessagingError`…). Only errors the code expects
 * implement it (an app down, a user unreachable): a bug never does.
 */
export interface LoggableError extends Error {
  toLogFields(): Record<string, unknown>;
}

export function isLoggableError(error: unknown): error is LoggableError {
  return (
    error instanceof Error &&
    typeof (error as Partial<LoggableError>).toLogFields === 'function'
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
   * warning with its fields, anything else as an incident (an error log,
   * with its stack).
   */
  failure(
    message: string,
    error: unknown,
    fields: { event: string } & Record<string, unknown>,
  ): void {
    if (isLoggableError(error)) {
      this.warn(message, { ...fields, ...error.toLogFields() });
    } else {
      this.error(message, error, fields);
    }
  }
}
