import { type ErrorLog, isLoggableError, Logger } from './logger.js';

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

describe('Logger', () => {
  const logger = new Logger('Probe');
  /** What Nest's logger receives, for each level. */
  const nestCalls = () => {
    const { nestLogger } = logger as unknown as {
      nestLogger: { warn(): void; error(): void };
    };
    return {
      warn: vi.spyOn(nestLogger, 'warn').mockImplementation(() => {}),
      error: vi.spyOn(nestLogger, 'error').mockImplementation(() => {}),
    };
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('gives Nest the event and the payload, and nothing else', () => {
    const { warn } = nestCalls();

    logger.warn('Reply not sent', 'x.not_sent', { attempt: 2 });

    expect(warn).toHaveBeenCalledWith('Reply not sent', {
      event: 'x.not_sent',
      payload: { attempt: 2 },
    });
  });

  describe('failure', () => {
    it('logs a loggable error as a warning, in the payload', () => {
      const { warn, error } = nestCalls();
      const appDown = new AppDownError();

      logger.failure('Reply not sent', 'x.not_sent', appDown, {
        durationMs: 12,
      });

      expect(warn).toHaveBeenCalledWith('Reply not sent', {
        event: 'x.not_sent',
        payload: { durationMs: 12, error: appDown },
      });
      expect(error).not.toHaveBeenCalled();
    });

    it('logs anything else as an incident, in the payload', () => {
      const { warn, error } = nestCalls();
      const bug = new TypeError('Cannot read properties of undefined');

      logger.failure('Reply not sent', 'x.not_sent', bug);

      expect(error).toHaveBeenCalledWith('Reply not sent', {
        event: 'x.not_sent',
        payload: { error: bug },
      });
      expect(warn).not.toHaveBeenCalled();
    });
  });

  it('knows a loggable error by its toLog', () => {
    expect(isLoggableError(new AppDownError())).toBe(true);
    expect(isLoggableError(new Error('boom'))).toBe(false);
    expect(
      isLoggableError({ toLog: () => ({ name: 'x', message: 'x' }) }),
    ).toBe(false);
  });
});
