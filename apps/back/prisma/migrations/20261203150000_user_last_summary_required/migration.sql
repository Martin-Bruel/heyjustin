-- Every user has a last summary date: a new one, their registration (nothing
-- to tell before); an existing one, 3 months ago (the summary goes back 30
-- days at most).
UPDATE "User" SET "lastSummaryAt" = now() - interval '3 months' WHERE "lastSummaryAt" IS NULL;
ALTER TABLE "User" ALTER COLUMN "lastSummaryAt" SET DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "User" ALTER COLUMN "lastSummaryAt" SET NOT NULL;
