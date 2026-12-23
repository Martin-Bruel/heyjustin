# 029: Receipts with several VAT rates, one invoice line per rate

Date: 2026-12-10 · Status: accepted · Supersedes the refusal of several VAT
rates of [010](010-ai-extraction.md) · Issue #14 · Exempt and negative lines
added by [037](037-exempt-and-negative-vat-lines.md)

## Context

A receipt printing several VAT rates was refused
(`RECEIPT_SEVERAL_VAT_RATES`). Such receipts are common for our users: a
restaurant (10 % food, 20 % alcohol), a supermarket (5.5 % and 20 %), a
hotel. Pennylane's import already takes several invoice lines, each with its
VAT rate. A French receipt must break the VAT down by rate.

## Decision

- **The AI reads the breakdown** (the VAT summary printed per rate:
  base, VAT, amount VAT included): `vatLines`, one entry per rate printed,
  its amounts as printed (`null` when not printed), next to the total and
  the total VAT. A single rate with no breakdown printed: its amount VAT
  included is the total, its VAT the total VAT, both printed.
- **One rule for every line, one rate or several** (`toExtraction`):
  - a line needs its VAT and its base (printed, or its amount VAT included
    minus its VAT): no line without its amounts;
  - its VAT must match base × rate within 2 cents or 2 % (rounding per
    item): a larger gap is a misreading (a base read in the VAT included
    column, a wrong rate);
  - the lines must add up to the totals within a cent per line, that cent
    going to the largest line so they add up exactly;
  - a rate printed twice stays two lines, checked like the others; the
    total VAT not printed is the VAT of the lines added up;
  - otherwise `RECEIPT_VAT_BREAKDOWN_UNREADABLE` (renamed from
    `RECEIPT_SEVERAL_VAT_RATES`, not deployed): "the VAT of each rate could
    not be read". Every rate must still be French (decision 016).
- **Kept as lines**: `Extraction.vatLines`, `InvoiceDetails.vatLines`
  (`{ rateBasisPoints, netCents, vatCents }`, at least one, adding up to the
  totals: an invariant), stored in a JSON column `Ticket.vatLines` that
  replaces `vatRateBasisPoints` (nothing queries by rate; the mapper checks
  its shape when reading). The totals stay columns: the bank matching and
  the summary use them.
- **Imported as one Pennylane invoice line per rate**, each with its amount
  VAT included, its VAT and its rate code.
- **The recap** shows one VAT line per rate, the lowest rate first.

## Consequences

- More fields for the AI to read: the model choice (issue #13) is measured
  with several-rate receipts in the bench.
- New for single-rate receipts: the VAT is checked against the rate, and a
  rate reported without its amounts is refused (before, the totals were
  enough). The bench tells how many good receipts this refuses.
- A receipt printing several rates without the VAT of each stays refused:
  guessing the split would make wrong accounting.
- To confirm on the Pennylane sandbox (`npm run test:e2e`): an invoice at
  10 % and 20 % imports as complete.
