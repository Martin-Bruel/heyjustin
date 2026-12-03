-- Decision 023: the recap is never rewritten, and the reaction stops at the
-- import (📥), the bank matching is never shown by a reaction.

ALTER TABLE "Ticket" DROP COLUMN "recapMessageId";

-- PENDING (🕓), MATCHED (✅) and MANUAL (⚠️) all become IMPORTED (📥): the
-- reaction shown stays the one of the import; a PostgreSQL enum value cannot
-- be dropped, the type is rebuilt
ALTER TYPE "Reaction" RENAME TO "Reaction_old";
CREATE TYPE "Reaction" AS ENUM ('IMPORTED', 'FAILED', 'DUPLICATE', 'CANCELLED');
ALTER TABLE "Ticket" ALTER COLUMN "displayedReaction" TYPE "Reaction" USING (
  CASE "displayedReaction"::text
    WHEN 'PENDING' THEN 'IMPORTED'
    WHEN 'MATCHED' THEN 'IMPORTED'
    WHEN 'MANUAL' THEN 'IMPORTED'
    ELSE "displayedReaction"::text
  END
)::"Reaction";
DROP TYPE "Reaction_old";
