# Backlog

Observed while using the product, to build next. Each item says what was
seen, what it means and the leads. When one is designed, it becomes a
decision record; when a point blocks it, it goes to
[open-questions.md](open-questions.md).

## Tell the user when a ticket is matched

Seen on 2026-12-02, first run from Discord to the Pennylane sandbox: after
the recap, the user only sees the reaction change (🕓 → ✅). A reaction on
an old message is easy to miss: the thread of the ticket is lost.

- A reply to the user's message when the ticket is `MATCHED`, like the one
  sent for `MANUAL` (`TicketNotifierService.reportIssue`), e.g. "✅ Matched
  with the bank payment of 30/11/2026 (€50.40)". The transaction is known
  only when we match it (its date and amount are in the transaction we
  picked); for a ticket matched in Pennylane by someone else, a shorter
  text without it.
- The rule could become "every final status is told by a reply", the
  reaction staying as a summary on the message.
- WhatsApp: the match comes days after the user's last message, outside
  the free 24 h window: a paid template (see the open question on how the
  user follows a ticket).

## Messages in the user's language

Most customers will be French; every text sent to users is in English
today (`ticket-messages.ts`, dates and amounts in `en-GB`).

- A language per user: a `User.language` field (`en` | `fr`), set at
  onboarding, French by default. To decide: per user or per company, and
  whether to guess it from the channel (Discord locale, WhatsApp phone
  prefix).
- i18n library or not: a dozen short texts, two languages, no plurals
  beyond the file count. A typed dictionary per language
  (`Record<Language, TicketTexts>`, a missing translation is a compile
  error) is enough for now; `nestjs-i18n` (JSON files, interpolation,
  plurals) becomes worth it with more languages, texts edited by non
  developers, or an HTTP API negotiating `Accept-Language`.
- Formats follow the language: `Intl` with `fr-FR` (30/11/2026, 50,40 €)
  instead of `en-GB`.
- The AI prompt and the issues kept on tickets stay in English (logs,
  support); only what is sent to the user is translated, the issue mapped
  to a text at sending time.

## Bank matching for invoices paid later

Seen on 2026-12-02: an invoice issued on one date and paid 30 days later
(payment terms) is never matched: the rule wants a transaction on the day
printed on the receipt (decision 016), and the ticket goes `MANUAL` after
10 days, before the payment even exists. Receipts (paid at the till) fit
the rule; invoices with payment terms do not.

Leads, to combine into a more reliable rule:

- **Read the due date**: the AI reads the due date or the payment terms
  when printed ("payable à 30 jours", "échéance"); the search window goes
  from the issue date to the due date plus a few days, and `MANUAL` comes
  after the due date instead of 10 days after the import.
- **Clues in the bank label**: the supplier name ("BRUEL VALIDEX" in
  "BRUEL VALIDEX 171 0029"), the invoice number, or a SEPA reference often
  appear in the label. A transaction with the exact amount and such a clue
  is a strong match even days away from the invoice date; a score (amount,
  date distance, name in the label) instead of the "same day" filter.
- **Only one candidate**: keep refusing when several transactions fit; the
  wider window makes it more frequent, the label clues must break the tie.
- Earlier leads (open questions, "More reliable bank matching"): a small
  text model comparing the label and the supplier, transaction enrichment
  APIs (Plaid Enrich, Ntropy, Bud), a public base of French bank labels.
- Measure first: how many tickets go `MANUAL`, and why
  (`ticket.status.changed` with `issue`), on real use.
