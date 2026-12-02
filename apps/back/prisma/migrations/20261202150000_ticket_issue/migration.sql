-- One column for why a ticket stopped: FAILED (a fixed text shown to the
-- user) and now MANUAL (why the bank match is left to the accountant).
ALTER TABLE "Ticket" RENAME COLUMN "failureReason" TO "issue";

-- Existing MANUAL tickets got there after 10 days without a match (the
-- deleted-invoice case was rare and is not told apart): the same issue.
UPDATE "Ticket" SET "issue" = 'no_match_in_time' WHERE "status" = 'MANUAL' AND "issue" IS NULL;
