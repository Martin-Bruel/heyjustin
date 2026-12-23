# 037: Exempt and negative VAT lines, a discount kept as its own line

Date: 2026-12-23 · Status: accepted · Amends [029](029-several-vat-rates.md)

## Context

A wholesaler's invoice (Promocash) was refused
(`RECEIPT_VAT_BREAKDOWN_UNREADABLE`). Its VAT breakdown has three lines:
5.5 %, 20 %, and a discount at the foot of the invoice printed as an exempt
line, `EXO`, -0.88 € before VAT, its VAT cell empty. Read 3 times, Small
left the `EXO` line out twice (the bases then miss 0.88 € of the total), and
read it once with its VAT as not printed (a line needs its VAT). Read right,
the negative line would still have broken the invariant of
`InvoiceDetails` (no negative line).

## Decision

- **The AI lists exempt and negative lines too**: an exempt line (`EXO`,
  exonéré) is a rate of 0, a line printed negative (a discount) keeps its
  sign (prompt and schema descriptions).
- **An exempt line's VAT is 0 when none is printed** (`toExtraction`): a 0 %
  rate has no VAT to print, so this is not a guess.
- **A VAT line may be negative**; the total and the total VAT may not (a
  negative total stays a credit note). Every rule of 029 applies as before:
  the VAT of a line matches its base × rate (the tolerance taken on its
  absolute value), the lines add up to the totals.
- **Imported as is**: one Pennylane invoice line per rate, the discount as
  an `exempt` line of -0.88 €. Checked on the sandbox (`npm run test:e2e`):
  imported as complete.

## Consequences

- On the bench (`mistral-small-2603`), the Promocash invoice is read right 4
  times out of 4 with the new prompt, 0 out of 4 before. The other receipts
  read the same with either prompt.
- The recap shows the discount as `TVA (0 %) : 0,00 €`: its amount is not
  shown, as for any line.
- A discount printed at a taxed rate (a negative line at 20 %) is checked
  like any line: its VAT must match its base × rate.
