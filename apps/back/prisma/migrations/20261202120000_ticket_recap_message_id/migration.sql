-- The recap message sent for the ticket, saved as soon as it is sent, so any
-- flow can rewrite it with the outcome. Existing tickets: NULL, their recap
-- is not rewritten (best-effort).
ALTER TABLE "Ticket" ADD COLUMN "recapMessageId" TEXT;
