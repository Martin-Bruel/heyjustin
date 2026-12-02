# 019: The ticket owns its invoice details; the reading happens at reception

Date: 2026-12-02 · Status: accepted · Refines [010](010-ai-extraction.md)

## Context

`Extraction`, the result of reading a receipt, belonged to `receipts` but
lived on the ticket until the end: ten files of `tickets` imported it, the
import and the bank matching worked on "the extraction" long after the
reading, and it was stored as columns of the ticket. The frontier between
the two modules was blurred. `ExtractTicketService` had a single caller,
`ReceiveTicketService`, and re-read from the database a file that the
caller had in memory.

## Decision

- **`receipts` gives a result, `tickets` owns the data.** `Extraction` is a
  plain interface (already checked by `toExtraction`, no invariants); the
  ticket keeps its own `InvoiceDetails` (`tickets/models/invoice-details.ts`,
  with `InvoiceSupplier` and the invariants, `InvalidInvoiceDetailsError`):
  what the supplier invoice is made of, recapped, imported, matched.
- **Converted once, at reception**: `ticket.recordInvoiceDetails(new
  InvoiceDetails(extraction))` (the transition was `recordExtraction`; the
  ticket does not say where its data comes from). After it, `tickets` never
  speaks of extraction again: `state.invoiceDetails`.
- **`ExtractTicketService` is merged into `ReceiveTicketService`**: the
  reading only happens at reception. The received file goes to the reader
  as is (no `findFile`, no "File not found" case). A "read again" feature
  would bring a service back.
- `receipts` and `tickets` stay two modules: the reading (prompt, schema,
  rules, supplier matching) changes with the models, the lifecycle does
  not, and `receipts` never depends on the lifecycle.

## Consequences

- Two types with the same fields, on purpose: a reading result and the
  ticket's data may diverge (e.g. the user correcting an amount on the
  recap).
- No migration: the columns were already the ticket's.
- `ReceiveTicketService` is the use case orchestrator from the message to
  the recap: longer, read top-down.
- The log event `ticket.extraction.failed` (an unknown error while reading)
  keeps its name.
