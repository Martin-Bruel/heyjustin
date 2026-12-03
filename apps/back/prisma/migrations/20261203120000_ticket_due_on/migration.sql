-- When the invoice is to be paid (the issue date for a receipt paid at once):
-- the bank matching waits until then. Existing tickets were all read as
-- paid at once: their issue date.
ALTER TABLE "Ticket" ADD COLUMN "dueOn" DATE;
UPDATE "Ticket" SET "dueOn" = "issuedOn" WHERE "issuedOn" IS NOT NULL;
