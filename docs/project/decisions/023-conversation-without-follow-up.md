# 023: A conversation without follow-up, the same on every channel

Date: 2026-12-03 · Status: accepted · Supersedes the recap rewrite of
[005](005-generic-messaging-module.md) and [013](013-pennylane-import.md),
the reactions after the import of [014](014-no-reaction-before-import.md),
when the bank matching runs and how `MANUAL` is told in
[016](016-bank-matching.md) · The `summary` command in every language:
[025](025-user-language.md) · The ❌ group of the summary superseded by
[035](035-summary-failures-after-validation.md): the failures after the
validation only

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
  user is in the conversation: an answer to their receipt, click or command.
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
- **The `summary` command** (`SendSummaryService`): the text `summary` (case
  and spaces ignored; English only until the user's language is handled)
  gets, as a reply, every change of the user's tickets since their last
  summary, 30 days at most, grouped by what became of them: ✅ matched,
  ⚠️ to be matched by the accountant (and why), 📥 waiting for the payment
  (and its due date), ❌ not imported (send again), ⏳ waiting for the
  validation. Cancelled and duplicate tickets are left out. 5 tickets per
  group at most ("… and N more"), under Discord's 2,000 characters. The
  repository records `statusChangedAt` with every status change; the user
  keeps `lastSummaryAt` (required: their registration at first, nothing to
  tell before), saved only once the summary is sent. The summary starts at
  the later of the last summary and 30 days ago, and says so ("Since
  03/11/2026"). The recap ends
  with a line naming the command.

## Consequences

- The user learns what became of a ticket after the import (matched, to be
  done by the accountant) only by asking for a summary.
- No template, no message outside the window: the conversation costs only
  answers to the user.
- A ticket going `MANUAL` is visible to the accountant in Pennylane (its
  invoice stays unmatched) and to the user in the summary.
