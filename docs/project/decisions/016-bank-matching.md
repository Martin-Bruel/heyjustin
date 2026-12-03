# 016: Bank matching on the same day and amount, MANUAL otherwise

Date: 2026-11-30 · Status: accepted; the rule and the `MANUAL` delay superseded by [022](022-bank-matching-window-and-supplier-label.md) (2026-12-03); the run right after the import, the reactions and the `MANUAL` reply superseded by [023](023-conversation-without-follow-up.md) · Amends [013](013-pennylane-import.md) (VAT)

## Context

Once imported, an invoice waits for its bank transaction. Pennylane only
suggests matches (supplier, label, date, amount) and validates them
automatically only when a company turns that option on; its suggestions are
not in the API. Checked against the sandbox (`npm run test:e2e`):

- `GET /transactions` filters on `date` (`eq`); a debit is negative
  (`"-12.34"`); `outstanding_balance` is the unsigned amount before any
  match and `"0.0"` once matched (`attachment_required` stays `true`);
- `POST /supplier_invoices/{id}/matched_transactions` (`transaction_id`)
  matches: the invoice becomes `reconciled` and `paid`.

## Decision

- **One run sorts the pending tickets of a company** against their invoices
  in Pennylane (one request), then handles each group its own way
  (`MatchTicketsService`):
  - already matched (invoice reconciled, by the accountant or Pennylane's
    automatic validation) → `MATCHED`, nothing written (which transaction
    is not fetched nor stored: Pennylane keeps it, nothing here reads it;
    2026-12-02, before: one request per ticket to store its id);
  - out of scope (invoice deleted or archived, or 10 days since the import,
    `importedAt`) → `MANUAL` ⚠️ with its issue (`invoice_not_in_pennylane`,
    `no_match_in_time`), told to the user as a reply: why, and not to send
    it again (2026-12-02). `MANUAL` stays apart from `FAILED`: the invoice
    is in Pennylane, the user must not resend it. Both keep their issue in
    the `issue` column; `TicketNotifierService.reportIssue` derives the
    message from the ticket's state.
  - awaiting a match → the rule below; matched → `MATCHED` ✅ (the
    transaction id is logged only), otherwise left for the next run.
- **The rule, simple on purpose** (`MatchTicketsService.matchAwaitingTickets`,
  read top-down: the days' transactions, what each ticket fits, the single
  fits matched; 2026-12-02, before: a `TransactionMatcherService`): a debit of
  the same day as the date printed on the receipt, of exactly its total, in
  the same currency, not matched yet, wanted by no other ticket. Several
  fitting transactions → the ticket waits, and goes `MANUAL` after 10 days:
  the transaction reaches Pennylane days after the payment (bank, then
  Pennylane's sync), the only reason to wait.
- **When**: right after the import (the payment may be in the bank already),
  then every 3 hours by `TicketMatchingJob` (`@nestjs/schedule`), company by
  company, one transactions request per receipt day. In memory: one app
  instance; a run still going makes the next one skip, and so does a
  company being matched already (the job and the run after an import at
  once: a lock per company in `MatchTicketsService`, 2026-12-02). Pennylane failures
  leave the tickets `PENDING_MATCH` for the next run.
- **Only complete invoices**: a receipt whose VAT rate is not French, or not
  printed, is refused at extraction (`FAILED`, with the reason) instead of
  being imported incomplete (013 sent it as `mixed`): a document rule,
  checked with the others by `toExtraction`.
- Constants in code, not in config: 3 hours, 10 days.

## Consequences

- The same day and amount is not proof: two payments of the same amount on
  the same day go `MANUAL` (after 10 days), and a wrong match is possible (another payment
  of that amount that day). More reliable matching (bank labels, transaction
  enrichment) is a later improvement.
- A card whose bank dates the transaction on the debit day (deferred debit)
  never matches: `MANUAL` after 10 days.
- Receipts without a printed VAT rate are refused, maybe many (some tills).
- Several app instances would run the job twice: a database lock first.
