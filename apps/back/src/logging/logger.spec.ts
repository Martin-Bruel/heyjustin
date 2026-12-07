import { type ErrorLog, isLoggableError, Logger } from './logger.js';

class AppDownError extends Error {
  toLog(): ErrorLog {
    return {
      name: 'AppDownError',
      message: 'App down',
      payload: { code: 503 },
    };
  }
}

describe('Logger.failure', () => {
  const logger = new Logger('Probe');

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('logs a loggable error as a warning, with what it says and where the flow was', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(logger, 'error').mockImplementation(() => {});

    logger.failure('Reply not sent', 'x.not_sent', new AppDownError(), {
      ticketId: 't1',
    });

    expect(warn).toHaveBeenCalledWith('Reply not sent', {
      event: 'x.not_sent',
      error: {
        name: 'AppDownError',
        message: 'App down',
        payload: { code: 503 },
      },
      ticketId: 't1',
    });
    expect(error).not.toHaveBeenCalled();
  });

  it('logs anything else as an incident, with the error', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(logger, 'error').mockImplementation(() => {});
    const bug = new TypeError('Cannot read properties of undefined');

    logger.failure('Reply not sent', 'x.not_sent', bug);

    expect(error).toHaveBeenCalledWith('Reply not sent', bug, {
      event: 'x.not_sent',
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('knows a loggable error by its toLog', () => {
    expect(isLoggableError(new AppDownError())).toBe(true);
    expect(isLoggableError(new Error('boom'))).toBe(false);
    expect(
      isLoggableError({ toLog: () => ({ name: 'x', message: 'x' }) }),
    ).toBe(false);
  });
});
