# 030: Small reads every receipt, Large reads again on request, measured by a bench

Date: 2026-12-10 · Status: accepted; Large reading again on request
superseded by [031](031-caption-as-hint.md) (the sender's caption as a
hint), Small alone at its default reasoning · Supersedes the saas model of
[015](015-editions.md) · Issue #13

## Context

A reading with Large 4 at its default reasoning took 35 s (3,397 output
tokens for a ~150-token answer), another 73 s (a first attempt timed out at
60 s). On WhatsApp, "typing…" lasts 25 s at most (decision 028). Decision
015 fixed Large 4 `low` for the saas because Small 4 misread a blurry
photo, without measuring either.

## Decision

- **A reading bench** (`apps/back/eval/`, `npm run eval:record`, `npm run
  eval`; its own vitest config, never in the unit tests nor the pre-commit
  hook): reads every receipt of a gitignored dataset (real receipts:
  personal data) with the production code (prompt, schema, `toExtraction`)
  and the model of the run (`EVAL_MODEL`, `EVAL_REASONING`), compares with
  an expected file corrected by hand, and prints per receipt the duration,
  the output tokens and the fields read wrong. No known suppliers are sent:
  the supplier is the printed one. Run it before changing the model, the
  provider or the prompt.
- **Measured on 9 receipts** (invoices, a restaurant receipt at 10 % and
  20 %, a blurry highway receipt), 2026-12-10:

  | | Small | Large 4 `low` |
  |---|---|---|
  | duration | 2 to 5 s | 10 to 29 s, median 15 s |
  | output tokens | 150 to 200 | 740 to 2,850 |
  | cost | 1 | ~2 |
  | read wrong | the blurry receipt's supplier; a supplier name variant; a total read as the amount left to pay (refused: zero total) | a SIREN missed |

  Large reads the blurry receipt right; otherwise it does not read better,
  for 4 to 6 times the time.
- **Small reads every receipt; Large reads it again when the user asks**:
  a Read again button on the recap (a wrong value that looks right: only
  the user sees it), a Retry button on a reading failure a stronger model
  can fix. Small's errors seen are all caught: a name variant by the
  company's supplier list, a refusal by Retry, a wrong name by Read again; a
  SIREN missed only leaves the new supplier without it.
- **Two prompt rules** from the bench: a short date with a two-digit year is
  day, month, year in 20YY (`15/07/26`: Small read 2015-07-26); the total
  is the invoice's total VAT included, not the amount left to pay (0 on an
  invoice already paid).

## Consequences

- Small alone, before the buttons, would leave the user no way out of a
  misreading but cancelling: the saas switches with issue #15.
- 9 receipts is little: grow the dataset (blurry photos, several-rate
  receipts, platform invoices) and run the bench at each prompt or model
  change.
- Platform invoices (Uber, issued on behalf of the driver) have an open
  question on who the supplier is (`open-questions.md`).
- Failed AI attempts leave no log, and the 60 s timeout is long for a user
  waiting: moved to issue #15.
