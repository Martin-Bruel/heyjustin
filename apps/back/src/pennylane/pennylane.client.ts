import { Logger } from '../logging/index.js';
import { Inject, Injectable } from '@nestjs/common';
import {
  CircuitBreakerPolicy,
  ResilienceError,
  ResiliencePolicy,
  ResilienceTimeoutError,
  RetryPolicy,
  TimeoutPolicy,
} from '@nestjs/resilience';
import {
  PennylaneConflictError,
  PennylaneError,
  PennylaneForbiddenError,
  PennylaneNotConnectedError,
  PennylaneNotFoundError,
  PennylaneRateLimitedError,
  PennylaneRejectedError,
  type PennylaneRejection,
  PennylaneUnauthorizedError,
  PennylaneUnavailableError,
} from './errors/pennylane.error.js';
import { PENNYLANE_LOG_EVENTS } from './pennylane-log-events.js';
import { type PennylaneConfig, pennylaneConfig } from './pennylane.config.js';
import { CompanyRepository } from '../companies/index.js';
import type {
  PennylaneFilter,
  PennylanePage,
} from './models/pennylane-api.types.js';

export interface PennylaneRequest {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  /** relative to the base URL, e.g. `/suppliers` */
  path: string;
  query?: Record<string, string | number | PennylaneFilter[] | undefined>;
  /** sent as JSON */
  json?: unknown;
  /** sent as multipart/form-data (file uploads) */
  form?: FormData;
  /**
   * Retry a 409: Pennylane answers it while an uploaded file is not processed
   * yet ("retry after a few seconds"). Off by default: elsewhere a 409 means
   * "already exists" and retrying changes nothing.
   */
  retryOnConflict?: boolean;
}

/** Pennylane allows 25 requests per 5 seconds and per token. */
const MAX_ATTEMPTS = 4;
const TIMEOUT_MS = 30_000;
/** When a 429 has no usable retry-after header. */
const DEFAULT_RATE_LIMIT_WAIT_MS = 5_000;
/** Longest wait accepted from a retry-after header. */
const MAX_WAIT_MS = 30_000;
const CONFLICT_WAIT_MS = [2_000, 4_000, 8_000];
const MAX_LOGGED_MESSAGE = 300;
const PAGE_SIZE = 100;

/**
 * HTTP client of the Pennylane API v2: thin, knows no business. The token is
 * passed to each call (one per company) and never logged.
 *
 * Each call runs under a @nestjs/resilience policy, as the ai module does:
 * - retry, only what is safe to repeat: a 429 (the request was not
 *   processed), after its retry-after, and when asked a 409 "not ready".
 *   Never a timeout or a 5xx: the write may have happened. Callers make
 *   writes idempotent first (`external_reference`), or let their flow retry;
 * - a circuit breaker shared by every company: when Pennylane fails (5xx,
 *   timeouts, network), calls stop for 30 s instead of piling up. 4xx do not
 *   count: they are about one request or one token;
 * - a timeout per attempt, which aborts the request.
 */
@Injectable()
export class PennylaneClient {
  private readonly logger = new Logger(PennylaneClient.name);
  private readonly policy = ResiliencePolicy.wrap(
    new RetryPolicy({
      name: 'pennylane retry',
      attempts: MAX_ATTEMPTS,
      retryIf: (error) =>
        error instanceof PennylaneRateLimitedError ||
        (error instanceof PennylaneConflictError && error.retryable),
      backoff: (attempt, error) => {
        const waitMs = waitMsBeforeRetry(attempt, error);
        this.logRetry(attempt, error, waitMs);
        return this.waitBeforeRetry(waitMs);
      },
    }),
    new CircuitBreakerPolicy({
      name: 'pennylane',
      recordIf: (error) =>
        error instanceof ResilienceTimeoutError ||
        error instanceof PennylaneUnavailableError,
    }),
    new TimeoutPolicy({ name: 'pennylane timeout', timeout: TIMEOUT_MS }),
  );

  constructor(
    @Inject(pennylaneConfig.KEY)
    private readonly pennylaneConfig: PennylaneConfig,
    private readonly companyRepository: CompanyRepository,
  ) {}

  /** A call for the company, with its token. */
  async request<T>(companyId: string, request: PennylaneRequest): Promise<T> {
    const token = await this.tokenOf(companyId);
    return this.requestWithToken<T>(token, request);
  }

  /** Every item of a list, page after page (filters are re-sent each time). */
  async listAll<T>(
    companyId: string,
    request: Omit<PennylaneRequest, 'method'>,
  ): Promise<T[]> {
    const token = await this.tokenOf(companyId);
    const items: T[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.requestWithToken<PennylanePage<T>>(token, {
        ...request,
        method: 'GET',
        query: { ...request.query, limit: PAGE_SIZE, cursor },
      });
      items.push(...page.items);
      cursor = page.has_more ? (page.next_cursor ?? undefined) : undefined;
    } while (cursor);
    return items;
  }

  /**
   * The company's token (decision 018): where OAuth will refresh it.
   * Throws `notConnected` when the company has none.
   */
  private async tokenOf(companyId: string): Promise<string> {
    const token = await this.companyRepository.findPennylaneToken(companyId);
    if (!token) throw new PennylaneNotConnectedError();
    return token;
  }

  /**
   * A call with a token at hand, not the stored one of a company: to check
   * a token before it is stored (decision 017).
   */
  async requestWithToken<T>(
    token: string,
    request: PennylaneRequest,
  ): Promise<T> {
    const url = this.urlOf(request);
    const { method, path } = request;
    try {
      return await this.policy.execute(
        ({ signal, attempt }) =>
          this.send<T>(token, request, url, signal, attempt),
        { source: `${method} ${path}` },
      );
    } catch (error) {
      if (error instanceof PennylaneError) throw error;
      // a timeout, or the breaker open: Pennylane is not answering
      if (error instanceof ResilienceError)
        throw new PennylaneUnavailableError();
      throw error;
    }
  }

  /** The wait before a retry; overridden in tests so they do not wait. */
  protected waitBeforeRetry(ms: number): number {
    return ms;
  }

  /** One attempt: the response, or a PennylaneError. */
  private async send<T>(
    token: string,
    request: PennylaneRequest,
    url: URL,
    signal: AbortSignal,
    attempt: number,
  ): Promise<T> {
    const { method, path } = request;
    const startedAt = Date.now();
    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          ...(request.json === undefined
            ? {}
            : { 'Content-Type': 'application/json' }),
        },
        body:
          request.json === undefined
            ? request.form
            : JSON.stringify(request.json),
        signal,
      });
    } catch {
      // the timeout's own error: let the policy report it
      if (signal.aborted) throw signal.reason;
      // network error: the request may have been processed
      throw new PennylaneUnavailableError();
    }
    // the path only: the query can hold a supplier name
    this.logger.debug('Pennylane request', PENNYLANE_LOG_EVENTS.request, {
      method,
      path,
      status: response.status,
      attempt,
      durationMs: Date.now() - startedAt,
    });
    const { status } = response;
    if (response.ok) {
      return (status === 204 ? undefined : await response.json()) as T;
    }
    switch (true) {
      case status === 401:
        throw new PennylaneUnauthorizedError();
      case status === 403:
        throw new PennylaneForbiddenError();
      case status === 404:
        throw new PennylaneNotFoundError();
      // a file not processed yet: retried only when the request asked for it
      case status === 409:
        throw new PennylaneConflictError(request.retryOnConflict === true);
      // retried after the wait Pennylane asks for
      case status === 429:
        throw new PennylaneRateLimitedError(retryAfterOf(response));
      // not retried: the write may have happened
      case status >= 500:
        throw new PennylaneUnavailableError();
      // our request is wrong: Pennylane's reason, for the logs
      default:
        throw new PennylaneRejectedError(
          rejectionOf(await response.text().catch(() => '')),
        );
    }
  }

  private logRetry(attempt: number, error: unknown, waitMs: number): void {
    this.logger.warn(
      'Pennylane request retried',
      PENNYLANE_LOG_EVENTS.retried,
      {
        error,
        attempt,
        waitMs,
      },
    );
  }

  private urlOf(request: PennylaneRequest): URL {
    const url = new URL(`${this.pennylaneConfig.baseUrl}${request.path}`);
    for (const [name, value] of Object.entries(request.query ?? {})) {
      if (value === undefined) continue;
      url.searchParams.set(
        name,
        typeof value === 'object' ? JSON.stringify(value) : String(value),
      );
    }
    return url;
  }
}

/** A 429's retry-after, in ms, capped; `undefined` when absent or invalid. */
function retryAfterOf(response: Response): number | undefined {
  const header = response.headers.get('retry-after');
  const seconds = header === null ? NaN : Number(header);
  return Number.isFinite(seconds) && seconds >= 0
    ? Math.min(seconds * 1000, MAX_WAIT_MS)
    : undefined;
}

/** A 429's retry-after (or 5 s); for a 409 "not ready", 2, 4 then 8 s. */
function waitMsBeforeRetry(attempt: number, error: unknown): number {
  return error instanceof PennylaneRateLimitedError
    ? (error.retryAfterMs ?? DEFAULT_RATE_LIMIT_WAIT_MS)
    : (CONFLICT_WAIT_MS[attempt - 1] ?? CONFLICT_WAIT_MS.at(-1)!);
}

/**
 * Pennylane's error body, allow-listed: `{error}`, or `{message, code,
 * field}` for validation errors. Never `payload` (the value we sent).
 */
function rejectionOf(body: string): PennylaneRejection | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return undefined;
  }
  if (typeof parsed !== 'object' || parsed === null) return undefined;
  const source = parsed as Record<string, unknown>;
  const text = (value: unknown, max = MAX_LOGGED_MESSAGE) =>
    typeof value === 'string' ? value.slice(0, max) : undefined;
  const rejection: PennylaneRejection = {
    code: text(source.code),
    field: text(source.field),
    message: text(source.message) ?? text(source.error),
  };
  return (rejection.code ?? rejection.field ?? rejection.message)
    ? rejection
    : undefined;
}
