-- Portal: sales channels, B2B ledger and credit collections, stock, and the
-- change history (Activity page). Adds columns and tables only; nothing is
-- dropped or rewritten except the backfill at the end.
--
-- Production does not apply migrations on deploy (see
-- prisma/fixes/2026-12-12-catch-up-order-columns.sql). Apply it to Neon
-- BEFORE the backend that reads these columns goes live: paste
-- prisma/fixes/2026-12-13-portal-ledger-stock-audit.sql into the Neon SQL
-- editor (it also records this migration), or run `npx prisma migrate deploy`.

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "channel" TEXT NOT NULL DEFAULT 'WEBSITE',
ADD COLUMN     "deliveryFee" DOUBLE PRECISION,
ADD COLUMN     "discount" DOUBLE PRECISION,
ADD COLUMN     "discountCode" TEXT,
ADD COLUMN     "freeDelivery" BOOLEAN,
ADD COLUMN     "subtotal" DOUBLE PRECISION,
ADD COLUMN     "unitPrice" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "Sale" ADD COLUMN     "b2bClientId" TEXT,
ADD COLUMN     "channel" TEXT;

-- CreateTable
CREATE TABLE "CreditCollection" (
    "id" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,
    "batchId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT,
    "deletedAt" TIMESTAMP(3),
    "deletedBy" TEXT,

    CONSTRAINT "CreditCollection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockEntry" (
    "id" TEXT NOT NULL,
    "product" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "note" TEXT,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT,
    "deletedAt" TIMESTAMP(3),
    "deletedBy" TEXT,

    CONSTRAINT "StockEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "adminId" TEXT,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "action" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "changes" JSONB,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CreditCollection_saleId_idx" ON "CreditCollection"("saleId");

-- CreateIndex
CREATE INDEX "CreditCollection_date_idx" ON "CreditCollection"("date");

-- CreateIndex
CREATE INDEX "CreditCollection_batchId_idx" ON "CreditCollection"("batchId");

-- CreateIndex
CREATE INDEX "StockEntry_product_idx" ON "StockEntry"("product");

-- CreateIndex
CREATE INDEX "AuditLog_at_idx" ON "AuditLog"("at");

-- CreateIndex
CREATE INDEX "AuditLog_entity_entityId_idx" ON "AuditLog"("entity", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_adminId_idx" ON "AuditLog"("adminId");

-- CreateIndex
CREATE INDEX "Sale_b2bClientId_idx" ON "Sale"("b2bClientId");

-- AddForeignKey
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_b2bClientId_fkey" FOREIGN KEY ("b2bClientId") REFERENCES "B2BClient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditCollection" ADD CONSTRAINT "CreditCollection_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: a sale made from a website order came from the website.
UPDATE "Sale" SET "channel" = 'WEBSITE'
WHERE "channel" IS NULL
  AND "id" IN (SELECT "saleId" FROM "Order" WHERE "saleId" IS NOT NULL);
