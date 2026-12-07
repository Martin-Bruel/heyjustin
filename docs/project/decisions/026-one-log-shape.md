# 026: One shape for every log: the event's details in a payload

Date: 2026-12-07 · Status: accepted · Supersedes the fields at the root of
[008](008-structured-logs.md) and the error's shape in a log of
[024](024-typed-messaging-errors.md)

## Context

Every field passed to a log went to the root of the JSON object, next to the
flow context. The root changed from one event to the other: `reason` on an
ignored click, `from` and `to` on a status change, `code` on a reading
failure, `error` on some failures only. A query or a dashboard had to know
each event to know where to look. And a field of the event could silently
replace a field of the context (`channel`, `companyId` and `ticketId` were
passed by hand by the Discord client and the bank matching job).

## Decision

- **A closed root**, the same 8 keys for every log: `level`, `pid`,
  `timestamp`, `message`, `context` (Nest's: the class that logs), `flow`
  (the log context: its `type` and fields, the closed list of
  `log-context.ts`, `{}` outside a flow), `event`, `payload` (`{}` when
  empty). What depends on the flow (no `ticketId` before the ticket, none in
  an onboarding, no `messageId` in a job) stays inside `flow`, never at the
  root. `AppLogger` writes it;
  anything else passed goes into `payload`, even a field passed to Nest's
  logger directly.
- **`payload`: the event's details**, documented next to the event. One
  event per situation; an event covering several cases says which in its
  payload (`reason`, `from`/`to`).
- **The error in the payload**: `payload.error`, written by `AppLogger`: a
  `LoggableError`'s `toLog()` (`{ name, message, code?, details? }`,
  `details` its own additions, formerly `payload`), or for anything else
  Nest's own serialization (name, message, stack, a Node error's code,
  cause). OpenTelemetry's log model does the
  same: fixed fields, the event's attributes (exceptions included,
  `exception.*`, `error.type`) in a map. Nest's own errors (startup) are moved
  there too, under `event: "nest.log"`.
- **The `Logger` API enforces the shape**: `log`, `debug`, `warn`, `error`
  take `(message, event, payload?)`, `failure` `(message, event, error,
  payload?)`. It wraps Nest's logger instead of extending it: Nest's
  `log(message)` cannot be narrowed to require an event.
- **Context fields only from the context**: a loop opens a child context per
  iteration (`runInChildLogContext({ companyId })`, then `{ ticketId }` in
  the bank matching job), so every log of a ticket carries its `ticketId`,
  the status changes saved by the job included. Outside any flow (startup,
  the Discord connection), the payload says what the log is about.

## Consequences

- Grafana reads both objects flattened: `| json | flow_ticketId="t-1"`,
  `| json | payload_reason="already_answered"`.
- A failure's code is always at `payload.error.code`.
- Adding a field to a log never changes the root.
