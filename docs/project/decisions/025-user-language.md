# 025: Messages in the user's language

Date: 2026-12-07 · Status: accepted · Supersedes the Pennylane message as the
ticket's issue of [024](024-typed-messaging-errors.md), and the `summary`
command in English only of [023](023-conversation-without-follow-up.md) · The texts per language and the single place
applying the language superseded by [027](027-texts-beside-their-message.md)
· "vous" superseded by [036](036-tu-in-french.md): French texts say "tu"

## Context

Most customers are French; every text sent to users was in English, with
en-GB dates and amounts (issue #3). The reason of a failed ticket was stored
as an English sentence (the message of a `ReceiptRejectedError`, a
`PennylaneError`, or a constant), then shown in the failure reply and in the
summary: a stored sentence cannot be translated reliably.

## Decision

- **A language per user**: `User.language`, ISO 639-1 codes (`en`, `fr`), the
  codes Intl and the messaging apps use (the Prisma enum is in lower case,
  unlike the others). French by default, existing users included. No way to
  change it yet (set in the database).
- **A failed ticket stores a code, never a sentence**: `Ticket.errorCode`
  (formerly `issue`, a text), typed `FailureCode`, one code per former text
  (1:1), prefixed by the module that detects it:
  `RECEIPT_*` (`RECEIPT_REJECTION_CODES`, thrown by `toExtraction`), `AI_*`
  (`DOCUMENT_READ_ERROR_CODES`), `PENNYLANE_*` (`PENNYLANE_ERROR_CODES`),
  `TICKET_*` (an unexpected error while reading or importing, the recap not
  sent). A `MANUAL` ticket keeps its code in the same field
  (`ManualMatchingCode`: `TICKET_NO_MATCH_IN_TIME`). The row mapper refuses
  an unknown code.
- **One word, one format**: an error carries its code as `code` (the usual
  name: Node's `err.code`, Prisma's, tRPC's); its English message stays, for
  the logs only. Codes are in upper snake case (`PENNYLANE_UNAVAILABLE`, as
  Node's `ERR_*` or gRPC's `UNAVAILABLE`), log events in lower case with dots
  (`ticket.import.failed`, decision 008): an event says what happened, a
  code why, and a log line reads
  `{"event":"ticket.import.failed","code":"PENNYLANE_UNAVAILABLE"}`.
- **Who picks the code**: the integrations (`ai`, `pennylane`, `messaging`)
  throw one class per reason, which sets its own code
  (`new DocumentReadBudgetExceededError()`), as decided for errors in 024.
  A receipt rejection stays one class, `ReceiptRejectedError`, given its
  code (`new ReceiptRejectedError('RECEIPT_CREDIT_NOTE')`): 15 business
  verdicts with no data of their own, all handled the same way. The lists of
  codes stay explicit (`as const`, the type derived from them), as
  `HttpStatus` for Nest's exceptions.
- **The code becomes a text only when a message is sent**, in the module that
  talks to the user (`tickets`), never in the module that detects it: the
  same code can need another wording for another reader (an employee, an
  admin). A failure from weeks ago is shown in the user's language of the
  day.
- **Texts in TypeScript dictionaries, per module and per language**
  (`tickets/messages/texts/en.ts`, `fr.ts`): each text a constant or a
  function of its parameters, already-formatted values in; English is the
  reference type, a missing or extra key in another language does not
  compile. No i18n library (`nestjs-i18n`, ICU): two languages, texts written
  by developers, and the language comes from the recipient, not from an HTTP
  request. Worth revisiting with more languages or translators who are not
  developers.
- **One place applies the language**: a message builder returns a text for
  every language (`Translatable`); `UserMessagesService.send(user, message)`
  renders it, and its button labels, in `user.language`. `src/i18n/` holds the
  generic part (`Language`, the value formats per language,
  `defineMessage`), without any business.
- **French texts address the user as "vous"**. Dates and amounts follow the
  language (`fr-FR`; `en` keeps `en-GB`, day first).
- **The summary command in every language** for every user (`summary`,
  `résumé`, accents and case ignored); the recap names the user's own.

## Consequences

- Adding a failure code (a new rejection, a new Pennylane error) breaks the
  compilation of the texts until it is worded.
- Logs carry the stable code (`code: 'PENNYLANE_UNAVAILABLE'`) and, for an
  error, its English message.
- The AI prompt, the logs, and the error messages stay in English.
