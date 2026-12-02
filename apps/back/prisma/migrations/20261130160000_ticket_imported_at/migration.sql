-- AlterTable
ALTER TABLE "Ticket" ADD COLUMN "importedAt" TIMESTAMP(3);

-- Backfill: tickets imported before this column. Their import time is not
-- known; their last update is the closest (the import, unless they were
-- matched since). Required by the domain for PENDING_MATCH, MATCHED, MANUAL.
UPDATE "Ticket"
SET "importedAt" = "updatedAt"
WHERE "pennylaneInvoiceId" IS NOT NULL;
