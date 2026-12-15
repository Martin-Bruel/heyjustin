# Logging

Logs are meant to be queried (Loki/Grafana), not read line by line.

## stdout, readable in dev, JSON in production

- Logs go to stdout only, never to a file: in production an agent (Grafana
  Alloy, Promtail) reads the container logs and ships them to Loki. No file,
  no rotation to manage; the app knows nothing about Grafana.
- Two formats, from the environment: JSON when `NODE_ENV=production`, Nest's
  readable format otherwise.
- Readable format: only the event and payload, to keep lines short.
  JSON: the whole log, including the flow context.
- Nest's `ConsoleLogger` does both: `json: true` + `flattenParams: true`,
  and `redact` in both formats. Extend it once (`AppLogger`) and set it with
  `app.useLogger()`; classes keep
  `private readonly logger = new Logger(MyClass.name)`, with the app's
  `Logger` (the logging module's, which wraps Nest's), never Nest's own (an
  oxlint rule, `no-restricted-imports`, refuses it).
- Map Nest's `log` level to `info` in the JSON (Loki and Grafana expect it).
- Threshold from the environment: `NEST_LOG_LEVEL=">=log"` in production,
  `">=debug"` locally, `error` in tests.

## One shape for every log

A log is always the same JSON object: whatever it says, a query knows where
to look.

```jsonc
{
  "level": "info", "pid": 42, "timestamp": 1765100000000,
  "message": "Recap click ignored",           // for humans, can change freely
  "context": "ValidationAnswerService",       // the class that logs (Nest's)
  "flow": {                                   // the flow it happens in: the log context (below), `{}` outside a flow
    "type": "click", "channel": "DISCORD", "messageId": "recap-7",
    "userId": "u-1", "companyId": "c-1", "ticketId": "t-1"
  },
  "event": "ticket.click.ignored",            // what happened
  "payload": { "reason": "already_answered", "status": "IMPORTING" }  // its details, `{}` when none
}
```

```ts
this.logger.log('Recap click ignored', TICKET_LOG_EVENTS.clickIgnored, { reason, status });
```

- The root is always these 8 keys, nothing more, nothing less. What
  depends on the flow (no `ticketId` before the ticket exists, no
  `messageId` in a job, nothing at startup) is inside `flow`; what
  depends on the event, inside `payload`. Anything else passed goes into the
  payload, even a field passed to Nest's logger directly. The `Logger` API
  enforces it: `log`, `debug`, `warn` and `error` take
  `(message, event, payload?)`. **Why:** a key that only some logs have
  (`reason` here, `from` and `to` there, `ticketId` once known) makes
  queries and dashboards guess; and a field of the event could silently
  replace one of the context (`channel`).
- `flow` and `payload` stay apart: the flow is the same for every log
  of a flow and set by the flow, the payload is the event's own and set by
  the call. Grafana reads both flattened:
  `| json | flow_ticketId="t-1"`, `| json | payload_reason="already_answered"`.
- `payload`: the details of the event, its fields documented next to the
  event (`<module>-log-events.ts`). This is OpenTelemetry's log model: fixed
  fields, and the event's own attributes in a map.
- An error goes into the payload too, as `payload.error` (see Errors), as in
  OpenTelemetry, whose exception attributes are the log's attributes.
- A log written by Nest itself (startup, routes) gets `event: "nest.log"`,
  and its error goes into the payload as well.
- `event`: a stable `domain.object.action` name (`ticket.extraction.failed`).
  Dashboards filter and count on it; the message text can change freely.
  One event per situation; an event covering several cases says which in
  its payload (`ticket.status.changed`: `from`, `to`), never in a new root
  field.
- Event names live in one constant per module (`<module>-log-events.ts`):
  a typo would silently break a dashboard.
- Measure external calls with `durationMs`.
- An event logged at one place, not at every caller: a status change is
  logged by the repository that saves it (`TicketRepository`, which reads
  the stored status first), with the error code of a FAILED or MANUAL ticket,
  never by each flow.

## Levels

| Level | Use |
|---|---|
| `error` | Something failed and needs someone: an unhandled error, inconsistent data |
| `warn` | An expected failure handled by the business (e.g. extraction failed → ticket FAILED) |
| `info` (`log`) | A business step, once per step |
| `debug` | Details, off in production; also sensitive business data (amounts) |

## Automatic context per flow

Fields identifying the flow (ids of the message, user, entity…) are added to
every log automatically, through a context that follows the flow across
`await`s: nestjs-cls on Node's `AsyncLocalStorage`.

- Open the context once, at the entry point of a flow (`runInLogContext(fields, fn)`),
  then add fields as they become known (`assignLogContext({ ticketId })`).
  An HTTP request gets its context from `HttpLogContextInterceptor`,
  mounted for the whole app by `LoggingModule`: a controller never opens one.
  Guards and exception filters run outside it: log there only what needs
  no flow. The other entry points (a message, a job) call `runInLogContext`.
  For one iteration of a loop (a company, then a ticket, of a job), add them
  to its logs only: `runInChildLogContext({ ticketId }, fn)`.
- A log never passes a field of the context in its payload: within a flow,
  the context sets them, so following a ticket is always `flow_ticketId="t-1"`.
  Outside any flow (startup, a messaging app's connection), the payload says
  what the log is about (`companyId`, `channel`).
- Use `ClsService.run()` rather than the `@UseCls()` decorator for classes
  built with `new` in tests: the decorator requires an initialized Nest app.
- Never use `Scope.REQUEST` for this: it does not apply to non-HTTP flows and
  propagates to every dependent provider.
- The context is a closed, typed list in the logging module, not a
  `Record<string, unknown>`: one name per field across modules (dashboards
  and queries rely on it), and personal identifiers cannot slip in. Values
  are plain strings, so logging imports no type from the modules that depend
  on it. A new field is added to the types first.
  - **Opening**: a discriminated union, one member per kind of entry point
    (`FlowContext = MessageFlow | …`, discriminant `type`), with the fields
    that entry point must provide. `runInLogContext` takes it, so an entry
    point cannot open a flow with missing fields; `flow_type` is a filter in Grafana.
  - **Enrichment**: one optional set shared by every flow (`FlowEnrichment`,
    taken by `assignLogContext`). It cannot depend on the kind of flow: a
    service does not know at compile time which flow it runs in (the context
    lives in AsyncLocalStorage, at runtime).

## Personal and sensitive data

- Never log file contents, tokens, keys, or personal identifiers in clear
  (phone numbers). Configure `redact` with these field names as a safety net
  for objects logged by mistake.
- `redact` does not apply to message texts: never interpolate personal data
  into a message (`` `Message from ${phone}` ``).
- To follow a person without knowing who it is, log a truncated identifier
  (the last 4 digits): enough to spot a recurring sender, not to identify
  them. Not a plain hash: small spaces like phone numbers can be reversed by
  hashing them all; an HMAC is safe but needs a secret and a service.
- Business financial data (supplier, amounts): `debug` only.

## Errors

- Catch and log unhandled errors once, at the entry point of the flow
  (e.g. the messaging gateway), the error in the payload:
  `logger.error('Message handler failed', event, { error })`. For an HTTP
  request, Nest's exception handler is that entry point: it logs an error
  no filter answers (a 500), outside the request's flow. `Logger` only
  passes it; `AppLogger` writes it, with Nest's own serializer for a bug
  (`serializeError`: name, message, stack, a Node error's `code`
  (`ECONNREFUSED`), its cause). How a log is written is AppLogger's job,
  what to log the `Logger`'s.
- Do not log and rethrow at every layer: one error, one log. The context
  fields already say where it happened.
- An expected failure of an external system is an error class with fixed
  reasons and a `toLog()` returning `{ name, message, code?, details? }` (a
  `LoggableError`: no personal data, never the system's own text; `code` the
  one a caller stores, `details` what the error adds, e.g. the channel).
  Where the flow goes on after a failure, log it with
  `this.logger.failure(message, event, error, payload?)`: a `LoggableError`
  is a warning with `payload.error` its `toLog()`, anything else an incident
  (an error, with the stack); `payload` says where the flow was.
