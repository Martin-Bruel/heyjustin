import { isLoggableError, Logger } from './logger.js';

class AppDownError extends Error {
  toLogFields() {
    return { failure: 'AppDownError', status: 503 };
  }
}

describe('Logger.failure', () => {
  const logger = new Logger('Probe');

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('logs a loggable error as a warning, with its fields', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(logger, 'error').mockImplementation(() => {});

    logger.failure('Reply not sent', new AppDownError('down'), {
      event: 'x.not_sent',
    });

    expect(warn).toHaveBeenCalledWith('Reply not sent', {
      event: 'x.not_sent',
      failure: 'AppDownError',
      status: 503,
    });
    expect(error).not.toHaveBeenCalled();
  });

  it('logs anything else as an incident, with the error', () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(logger, 'error').mockImplementation(() => {});
    const bug = new TypeError('Cannot read properties of undefined');

    logger.failure('Reply not sent', bug, { event: 'x.not_sent' });

    expect(error).toHaveBeenCalledWith('Reply not sent', bug, {
      event: 'x.not_sent',
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it('knows a loggable error by its log fields', () => {
    expect(isLoggableError(new AppDownError('down'))).toBe(true);
    expect(isLoggableError(new Error('boom'))).toBe(false);
    expect(isLoggableError({ toLogFields: () => ({}) })).toBe(false);
  });
});
