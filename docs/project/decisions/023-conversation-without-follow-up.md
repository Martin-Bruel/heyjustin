# 023: A conversation without follow-up, the same on every channel

Date: 2026-12-03 · Status: accepted · Supersedes the recap rewrite of
[005](005-generic-messaging-module.md) and [013](013-pennylane-import.md),
the reactions after the import of [014](014-no-reaction-before-import.md),
when the bank matching runs and how `MANUAL` is told in
[016](016-bank-matching.md)

## Context

WhatsApp is the main channel (Cloud API, read on 2026-12-03):

- outside the 24 h customer service window (opened by a message of the
  user), only paid templates can be sent; a parameter of a template cannot
  hold a new line (reported by Twilio, Wati, Clickatell);
- reactions are service messages (inside the window only) and cannot be put
  on a message older than 30 days;
- a sent message cannot be edited, and reply buttons stay tappable;
- since 2026-10-01 messages inside the window are billed too, past 1,000
  free service messages a month per number.

Most documents are invoices received before they are paid (the law asks
for an invoice before the payment): the match comes days or weeks after the
user's last message. Telling it (a reaction 🕓 → ✅, a reply for `MANUAL`)
meant a paid template, or a reaction refused.

## Decision

- **We never write first.** Messages and reactions are sent only while the
  user is in the conversation: an answer to their receipt or click, and,
  later, to a command (the `summary` command, next).
- **The reactions stop at the import**: 📥 once in Pennylane (`IMPORTED`,
  for `PENDING_MATCH`, `MATCHED` and `MANUAL` alike, so the bank matching
  never changes it), ❌ failed (reading or import), 🚫 cancelled,
  🔁 duplicate. 🕓, ✅ and ⚠️ are gone.
- **The recap is never rewritten** (`recapMessageId`, `showAnswer` and
  `MessagingGateway.edit` removed): its buttons stay, a later click is
  ignored silently (a reply would cost a message, for a recap maybe far up
  the conversation).
- **Messages**: the recap, and the reply to a reading that failed (the user
  waits for the recap). An import that fails is told by ❌ only.
- **The bank matching runs only from the job** (`TicketMatchingJob`, every
  3 hours, unchanged), silently: it writes to Pennylane and to the database,
  nothing to the user. No more match right after the import (the payment is
  rarely in Pennylane yet: bank, then Pennylane's sync). `MANUAL` is no
  longer told as a reply.
- **The same behaviour on every channel**, Discord included, though it can
  edit: one model to reason about.

## Consequences

- The user learns what became of a ticket after the import (matched, to be
  done by the accountant) only by asking: the `summary` command, every
  change since the last summary, a month at most, mentioned under the
  recap's buttons (to build).
- No template, no message outside the window: the conversation costs only
  answers to the user.
- A ticket going `MANUAL` is visible to the accountant in Pennylane (its
  invoice stays unmatched) and to the user in the summary.
