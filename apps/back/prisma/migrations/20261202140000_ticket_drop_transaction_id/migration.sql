-- The matched bank transaction is kept by Pennylane only: never read here,
-- and fetching it cost one request per ticket matched in Pennylane.
ALTER TABLE "Ticket" DROP COLUMN "pennylaneTransactionId";
