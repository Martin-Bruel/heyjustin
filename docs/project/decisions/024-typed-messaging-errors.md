# 024: Messaging errors are typed, known failures logged as warnings

Date: 2026-12-04 · Status: accepted · Amends [005](005-generic-messaging-module.md) (errors) · The Pennylane message as the ticket's issue superseded by [025](025-user-language.md): a code · The error's shape in a log superseded by [026](026-one-log-shape.md): `payload.error`

## Context

`messaging` let the apps' raw errors through (discord.js errors, network
errors, a plain `Error` for a failed download); only `ChannelNotEnabledError`
was typed. `tickets` logged `error.message` as a warning in 6 places:

- no stable reason to filter on, a free text that differs per app;
- the user blocking the bot and a bug of ours were both a warning;
- an app's own text may hold personal data (WhatsApp sometimes echoes the
  phone number).

## Decision

- **General errors in `messaging/errors/`**, exported: an abstract
  `MessagingError` (implements `LoggableError`) and one class per reason,
  with no personal data: `ChannelNotEnabledError`,
  `MessagingUnreachableError`, `MessagingNotFoundError`,
  `MessagingRateLimitedError`, `MessagingRejectedError`,
  `MessagingUnavailableError`. Each carries only the `channel`, its log
  payload. The class says what failed, the caller's log what it asked. A caller tests the class
  (`instanceof MessagingUnreachableError`).
- **Each app extends them** (`discord/discord.errors.ts`:
  `DiscordUnreachableError extends MessagingUnreachableError`…, with no
  argument: the class says it all), and **one function per app maps its
  errors**, `toDiscordError`: one `switch`, case by case, building our
  errors. Discord's code, status and original error are not kept. Every method of
  `DiscordClient` throws `toDiscordError(error)` from its `catch`; `download`
  raises discord.js's `HTTPError` for a bad status, so it is mapped the same
  way. Cases: 10013, 50007, 90001 → unreachable; 10008, an HTTP 403 or 404
  (an attachment's signed URL expired) → not found; 50035, 10014, another
  HTTP 4xx → rejected; a rate limit or an HTTP 429 → rate limited; a 5xx, a
  timeout, a failed connection → unavailable. discord.js queues and retries
  a rate-limited API call by itself (`rejectOnRateLimit` unset). Any other
  error is returned as is: a bug.
- **One logging rule for a failure the flow goes on after**
  (`this.logger.failure`: the app's `Logger`, Nest's extended in the
  `logging` module, imported everywhere instead of Nest's, an oxlint rule
  refusing Nest's), `failure(message, event, error, payload?)`: a
  `LoggableError` (`MessagingError`, `PennylaneError`,
  `TicketRecipientUnavailableError`: `TicketUserNotFoundError`,
  `TicketUserMovedError`) is a warning with what it says,
  `error: { name, message, payload? }` (its `toLog()`, typed `ErrorLog`:
  the class name, its fixed message, what it adds such as the channel);
  anything else is an incident, an error log with its stack. `payload` at
  the call: where the flow was (a ticket id, a duration), at the root of the
  log. The three classes declare `implements LoggableError` (the compiler
  checks `toLog`).
  Used where `tickets` survives a message not shown (the processing
  indicator, a reply, the recap, a reaction, the summary), by the bank
  matching run and by the import.
- **Pennylane, the same pattern** (`pennylane/errors/pennylane.error.ts`,
  `PENNYLANE_FAILURES` and `PennylaneApiError` removed): an abstract
  `PennylaneError` and one class per reason, its fixed message in its
  constructor (it becomes the ticket's issue, shown to the user):
  `PennylaneNotConnectedError`, `PennylaneUnauthorizedError` (401),
  `PennylaneForbiddenError` (403), `PennylaneNotFoundError` (404),
  `PennylaneConflictError` (409), `PennylaneRejectedError` (400, 422),
  `PennylaneRateLimitedError` (429), `PennylaneUnavailableError` (5xx,
  timeout, network, breaker open), `PennylaneUnsupportedFileError`. A class
  keeps only what its reason needs:
  the 429's `retryAfterMs` and the 409's `retryable` (the client's retry
  reads them), the 400/422's `rejection` (Pennylane's allow-listed `code`,
  `field`, `message`: the only clue of a refused import, its log payload).
  The client maps an answer that is not ok where it reads it
  (`PennylaneClient.send`, one `switch` on the status), the retry choices in
  plain sight; the method, path and HTTP status are no longer on the error.

## Consequences

- Grafana can count failures by `error.name` (the class name), and an
  error log there means a bug.
- The import logs with `failure` too, then sets the issue: a
  `PennylaneError`'s message, or a fixed text for anything else.
