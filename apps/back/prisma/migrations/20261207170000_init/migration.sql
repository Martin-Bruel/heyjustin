-- The whole schema: the migrations were squashed into this one before the
-- first deployment (persistence.md).

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Language" AS ENUM ('en', 'fr');

-- CreateEnum
CREATE TYPE "Channel" AS ENUM ('WHATSAPP', 'DISCORD');

-- CreateEnum
CREATE TYPE "TicketStatus" AS ENUM ('RECEIVED', 'AWAITING_VALIDATION', 'IMPORTING', 'PENDING_MATCH', 'MATCHED', 'MANUAL', 'FAILED', 'CANCELLED', 'DUPLICATE');

-- CreateEnum
CREATE TYPE "Reaction" AS ENUM ('IMPORTED', 'FAILED', 'DUPLICATE', 'CANCELLED');

-- CreateTable
CREATE TABLE "Company" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "pennylaneApiToken" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Company_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "channel" "Channel" NOT NULL,
    "externalId" TEXT NOT NULL,
    "language" "Language" NOT NULL DEFAULT 'fr',
    "lastInboundAt" TIMESTAMP(3),
    "lastSummaryAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ticket" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "TicketStatus" NOT NULL DEFAULT 'RECEIVED',
    "channel" "Channel" NOT NULL DEFAULT 'WHATSAPP',
    "sourceMessageId" TEXT NOT NULL,
    "caption" TEXT,
    "displayedReaction" "Reaction",
    "supplierPennylaneId" BIGINT,
    "supplierName" TEXT,
    "supplierVatNumber" TEXT,
    "supplierRegistrationNumber" TEXT,
    "issuedOn" DATE,
    "dueOn" DATE,
    "totalCents" INTEGER,
    "vatCents" INTEGER,
    "vatRateBasisPoints" INTEGER,
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "pennylaneSupplierId" BIGINT,
    "pennylaneInvoiceId" BIGINT,
    "importedAt" TIMESTAMP(3),
    "errorCode" TEXT,
    "statusChangedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Ticket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TicketFile" (
    "ticketId" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "filename" TEXT,
    "data" BYTEA NOT NULL,

    CONSTRAINT "TicketFile_pkey" PRIMARY KEY ("ticketId")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_channel_externalId_key" ON "User"("channel", "externalId");

-- CreateIndex
CREATE INDEX "Ticket_companyId_status_idx" ON "Ticket"("companyId", "status");

-- CreateIndex
CREATE INDEX "Ticket_userId_statusChangedAt_idx" ON "Ticket"("userId", "statusChangedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Ticket_channel_sourceMessageId_key" ON "Ticket"("channel", "sourceMessageId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketFile" ADD CONSTRAINT "TicketFile_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

