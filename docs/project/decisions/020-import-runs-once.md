# 020: The Pennylane import runs once, without resuming

Date: 2026-12-02 · Status: accepted · Supersedes the "idempotent import" of [013](013-pennylane-import.md)

## Context

013 made the import safe to run again: the supplier id saved as soon as it
existed (`IMPORTING.supplierId`, `recordImportSupplier`), and a refused
import looked up by `external_reference` and reused. Nothing runs an import
again: no retry, no job. The app is not deployed; the code paid for a case
that does not happen yet.

## Decision

- **The import does, in order**: create the supplier if new, upload the
  file, import the supplier invoice, then record `PENDING_MATCH` or
  `FAILED`, save, sync the reaction. Nothing is saved in between.
- **An import cut halfway** (the server restarted after the supplier was
  created): the ticket stays `IMPORTING`, the supplier stays in Pennylane.
  Accepted for now.
- **`external_reference` = ticket id is kept**: Pennylane refuses it twice,
  so a ticket can never be imported twice; such a refusal is a failure
  (`FAILED`), not a recovery.
- Removed: `IMPORTING.supplierId`, the `recordImportSupplier` transition,
  `PennylaneInvoicesService.findByExternalReference`, the
  `ticket.import.recovered` log event, `TicketFailure` (its last use: a
  missing file, now a bug since the file is stored with the ticket).

## Consequences

- A ticket stuck in `IMPORTING` needs a hand (or a future recovery job,
  which would bring back the lookup by `external_reference`).
- A supplier created by a cut import may be created again if the user sends
  the receipt again.
