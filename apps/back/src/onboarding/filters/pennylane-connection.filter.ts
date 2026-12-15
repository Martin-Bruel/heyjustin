import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  GoneException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Response } from 'express';
import { PennylaneError } from '../../pennylane/index.js';
import { ConnectionLinkExpiredError } from '../errors/connection-link-expired.error.js';
import { PennylaneTokenRefusedError } from '../errors/pennylane-token-refused.error.js';

/**
 * The HTTP answers to the refusals of the connection page (decision 034),
 * telling it what to show:
 * - 410: the link is used, expired or unknown (send the receipt again);
 * - 422: the token is refused, `{ reason, missingScopes }`;
 * - 503: Pennylane does not answer, try again later.
 *
 * Logs nothing: ConnectPennylaneService logged them, in the request's log
 * flow (a filter runs outside it). Any other error goes on to Nest: a 500,
 * logged, its text never sent.
 */
@Catch(ConnectionLinkExpiredError, PennylaneTokenRefusedError, PennylaneError)
export class PennylaneConnectionFilter implements ExceptionFilter {
  catch(
    refusal:
      ConnectionLinkExpiredError | PennylaneTokenRefusedError | PennylaneError,
    host: ArgumentsHost,
  ): void {
    const answer =
      refusal instanceof ConnectionLinkExpiredError
        ? new GoneException()
        : refusal instanceof PennylaneTokenRefusedError
          ? new UnprocessableEntityException({
              reason: refusal.reason,
              missingScopes: refusal.missingScopes,
            })
          : new ServiceUnavailableException();
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(answer.getStatus())
      .json(answer.getResponse());
  }
}
