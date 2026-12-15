import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Observable } from 'rxjs';
import { runInLogContext } from './log-context.js';

/**
 * Opens the log context of every HTTP request (an `HttpFlow`): the logs of
 * its pipes, its controller and the services it calls carry the route.
 * Mounted for the whole app by LoggingModule: a controller never opens one.
 * Guards run before it: their logs are outside the flow.
 */
@Injectable()
export class HttpLogContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request>();
    // the route's pattern (`/tickets/:id`), never the ids of the URL
    const route = `${request.method} ${request.route.path}`;
    // Nest runs the handler in the async context handle() is called in
    return runInLogContext({ type: 'http', route }, () => next.handle());
  }
}
