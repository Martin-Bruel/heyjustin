# 021: Pennylane ids are kept as Pennylane gives them, numbers

Date: 2026-12-02 · Status: accepted

## Context

Pennylane ids (supplier, invoice, bank transaction) are integers, `int64` in
its API. We kept them as text on the ticket and in the database, so the
code converted back and forth (`String(...)` from Pennylane, `Number(...)` to
it) in the import, the bank matching and the reading.

## Decision

- **`number` in the code**, as in Pennylane's JSON: `InvoiceSupplier` /
  `ExtractedSupplier.pennylaneId`, `PennylaneInfo.supplierId` and
  `invoiceId`, `MATCHED.transactionId`, and the AI's `matchedSupplierId`
  (an integer in the reading schema). Exact up to 2^53.
- **`BIGINT` in the database** (`supplierPennylaneId`, `pennylaneSupplierId`,
  `pennylaneInvoiceId`, `pennylaneTransactionId`): `INTEGER` stops at 2^31.
  Prisma reads them as `bigint`: the ticket row mapper is the only place
  that converts.
- Migration `20261202130000_pennylane_ids_as_numbers` casts the existing text
  values (tested on a throwaway database).
- The transaction id is no longer stored at all (2026-12-02, decision 016):
  `pennylaneTransactionId` was dropped by `20261202140000_ticket_drop_transaction_id`.
