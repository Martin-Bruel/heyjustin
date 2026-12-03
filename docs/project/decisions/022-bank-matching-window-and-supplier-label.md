# 022: Bank matching over a payment window, the supplier named in the label

Date: 2026-12-03 · Status: accepted · Supersedes the rule and the `MANUAL`
delay of [016](016-bank-matching.md) · Amends [010](010-ai-extraction.md)
(due date), [013](013-pennylane-import.md) (`deadline`)

## Context

Seen on 2026-12-02 (GitHub issue "Bank matching for invoices paid later"):
an invoice paid 30 days after its issue date never matches, since 016 wants
a transaction on the day printed on the receipt, and the ticket goes
`MANUAL` 10 days after the import, before the payment exists. Two payments
of the same amount on the same day also went `MANUAL`.

What Pennylane offers (API v2, read on 2026-12-03): `GET /transactions`
filters `date` with `gteq`/`lteq` (no filter on label or amount); a
transaction has a `supplier`, but in the sandbox only once matched (an
unmatched `EASYJETKDK7NNT` had none, though a transaction of the same label
was matched with easyJet); its own matching suggestions are not in the API.

## Decision

- **The due date is read** (`dueOn`): the AI reports the due date printed
  (`dueOn`) and the payment terms printed (`paymentTermDays`), as facts;
  `toExtraction` takes the due date, else the issue date plus the terms,
  else the issue date (a receipt is paid when issued). A due date before
  the issue date or more than 90 days after it (French law caps terms at 60)
  is a misreading: dropped, not the receipt. Kept in `InvoiceDetails` and
  the `dueOn` column, shown in the recap when later than the issue date,
  sent to Pennylane as the invoice's `deadline` (013 sent the issue date).
- **The payment window**: from 3 days before the issue date (an order
  invoiced when shipped) to 10 days after the due date. One
  `/transactions` request per company run, from the earliest start to the
  latest end (016: one request per receipt day).
- **The rule** (`MatchTicketsService.matchAwaitingTickets`; the window and the `MANUAL` date are `Ticket` getters, `paymentWindow` and `manualMatchingAt`; the label check is `tickets/utils/bank-label.util.ts`), the amount
  always exact:
  1. candidates: in the window, a debit of exactly the total in the same
     currency, not matched yet;
  2. the ticket picks the single candidate whose label names its supplier,
     else the single candidate of its due date; otherwise it waits. The
     due date is the issue date for a receipt paid at once (016's rule), and
     the day of a direct debit or a scheduled transfer for an invoice with
     terms (2026-12-03: the issue date first, when nobody pays such an
     invoice);
  3. its pick is matched unless another ticket picks it too, or it was
     picked by date only and is a candidate of another ticket.
  The label names the supplier when a word of the supplier's name (3
  characters or more, not a legal form or a generic word such as SAS, LTD,
  FRANCE) is in it, without case, accents or punctuation:
  "BRUEL VALIDEX 171 0029" names "Bruel Validex SAS", "EASYJETKDK7NNT"
  names "easyJet".
- **`MANUAL`** (`no_match_in_time`) 10 days after the due date, or after the
  import when later (a receipt sent weeks after its payment): 10 days after
  the import for a receipt paid at once, as in 016.
- **Measured**: each run logs `ticket.match.summary` with the tickets
  matched and why the others wait (`noCandidate`, `undecided`: candidates,
  none named nor single on the due day, `contested`); `ticket.match.succeeded`
  says whether the label named the supplier (`namesSupplier`).
- Tiers rather than a weighted score: no real data to set weights and a
  threshold; tiers read and test like 016's rule.

## Consequences

- An invoice paid later matches when its label names the supplier; without
  it, only a transaction of its due date does: an invoice with terms paid at
  once by card, its supplier not named, goes `MANUAL`. A label that names the
  supplier by a trade name unrelated to the printed name (a parent company,
  a payment processor) is not recognised.
- A word in common is enough ("PAUL" in "PAULINE"): with the exact amount,
  a wrong match stays unlikely, not impossible.
- An invoice with terms waits up to 10 days after its due date before
  `MANUAL`, 🕓 shown meanwhile.
- "30 days end of month" is read as 30 days: a payment at the end of the
  next month falls outside the window, `MANUAL`.
- Left for later, to weigh with `ticket.match.summary` on real use: the
  invoice number and `transaction_reference` (Pennylane matching transfers
  itself), our own table of labels to suppliers, a text model on labels,
  asking the user which transaction, `transaction.supplier` (to check on a
  real account whether Pennylane sets it before a match).
