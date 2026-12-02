-- Pennylane ids are integers (int64 in its API): stored as such, not as text.
-- Existing values are Pennylane ids written as text: cast as is.
ALTER TABLE "Ticket"
  ALTER COLUMN "supplierPennylaneId" TYPE BIGINT USING "supplierPennylaneId"::BIGINT,
  ALTER COLUMN "pennylaneSupplierId" TYPE BIGINT USING "pennylaneSupplierId"::BIGINT,
  ALTER COLUMN "pennylaneInvoiceId" TYPE BIGINT USING "pennylaneInvoiceId"::BIGINT,
  ALTER COLUMN "pennylaneTransactionId" TYPE BIGINT USING "pennylaneTransactionId"::BIGINT;
