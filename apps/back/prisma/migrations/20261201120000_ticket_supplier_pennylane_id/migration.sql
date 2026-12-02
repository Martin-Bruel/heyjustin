-- The extraction's supplier is the one the invoice goes to: Pennylane's when
-- the company has it, else as read (decision 012). A ticket matched with an
-- existing supplier takes its Pennylane name; its identifiers stay as read
-- (Pennylane's were not stored).
UPDATE "Ticket"
SET "supplierName" = "matchedSupplierName"
WHERE "matchedSupplierId" IS NOT NULL AND "matchedSupplierName" IS NOT NULL;

-- AlterTable
ALTER TABLE "Ticket" RENAME COLUMN "matchedSupplierId" TO "supplierPennylaneId";
ALTER TABLE "Ticket" DROP COLUMN "matchedSupplierName";
