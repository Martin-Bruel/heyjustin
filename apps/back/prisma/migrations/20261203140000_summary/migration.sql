-- The summary command (decision 023): every change of a user's tickets since
-- their last summary.

-- When the status last changed; existing tickets: their last update, the
-- closest known
ALTER TABLE "Ticket" ADD COLUMN "statusChangedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE "Ticket" SET "statusChangedAt" = "updatedAt";
CREATE INDEX "Ticket_userId_statusChangedAt_idx" ON "Ticket"("userId", "statusChangedAt");

-- The last summary sent to the user; none yet
ALTER TABLE "User" ADD COLUMN "lastSummaryAt" TIMESTAMP(3);
