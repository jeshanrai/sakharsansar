-- Production database (Neon), 13 Dec 2026: the portal's new columns and tables.
--
-- Run this BEFORE the backend from the "portal: ledger, stock, invoices…"
-- commit goes live. That backend reads Order.channel and the other new
-- columns on every order query, the website's checkout included; without
-- them it fails with "The column `Order.channel` does not exist".
-- The current backend ignores the new columns, so running this first is safe.
--
-- Paste the whole file into the Neon SQL editor and run it once. It is the
-- migration 20261212120000_portal_ledger_stock_audit, written so that a
-- second run changes nothing:
--   1. adds the columns and tables (existing rows untouched; old orders read
--      as channel WEBSITE, sales with no channel stay blank);
--   2. records the migration in "_prisma_migrations", with the checksum
--      Prisma computes (SHA-256 of its migration.sql), but ONLY if every
--      column and table it creates is really there;
--   3. ends with a one-row checklist.

-- 1. Columns
ALTER TABLE "Order"
  ADD COLUMN IF NOT EXISTS "channel" TEXT NOT NULL DEFAULT 'WEBSITE',
  ADD COLUMN IF NOT EXISTS "deliveryFee" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "discount" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "discountCode" TEXT,
  ADD COLUMN IF NOT EXISTS "freeDelivery" BOOLEAN,
  ADD COLUMN IF NOT EXISTS "subtotal" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "unitPrice" DOUBLE PRECISION;

ALTER TABLE "Sale"
  ADD COLUMN IF NOT EXISTS "b2bClientId" TEXT,
  ADD COLUMN IF NOT EXISTS "channel" TEXT;

-- 1. Tables
CREATE TABLE IF NOT EXISTS "CreditCollection" (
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

CREATE TABLE IF NOT EXISTS "StockEntry" (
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

CREATE TABLE IF NOT EXISTS "AuditLog" (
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

-- 1. Indexes
CREATE INDEX IF NOT EXISTS "CreditCollection_saleId_idx" ON "CreditCollection"("saleId");
CREATE INDEX IF NOT EXISTS "CreditCollection_date_idx" ON "CreditCollection"("date");
CREATE INDEX IF NOT EXISTS "CreditCollection_batchId_idx" ON "CreditCollection"("batchId");
CREATE INDEX IF NOT EXISTS "StockEntry_product_idx" ON "StockEntry"("product");
CREATE INDEX IF NOT EXISTS "AuditLog_at_idx" ON "AuditLog"("at");
CREATE INDEX IF NOT EXISTS "AuditLog_entity_entityId_idx" ON "AuditLog"("entity", "entityId");
CREATE INDEX IF NOT EXISTS "AuditLog_adminId_idx" ON "AuditLog"("adminId");
CREATE INDEX IF NOT EXISTS "Sale_b2bClientId_idx" ON "Sale"("b2bClientId");

-- 1. Foreign keys
DO $$ BEGIN
  ALTER TABLE "Sale" ADD CONSTRAINT "Sale_b2bClientId_fkey"
    FOREIGN KEY ("b2bClientId") REFERENCES "B2BClient"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "CreditCollection" ADD CONSTRAINT "CreditCollection_saleId_fkey"
    FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 1. Backfill: a sale made from a website order came from the website.
UPDATE "Sale" SET "channel" = 'WEBSITE'
WHERE "channel" IS NULL
  AND "id" IN (SELECT "saleId" FROM "Order" WHERE "saleId" IS NOT NULL);

-- 2. Record the migration, if (and only if) everything it creates exists.
DO $$
DECLARE
  missing text[] := '{}';
BEGIN
  IF to_regclass('public."CreditCollection"') IS NULL THEN missing := missing || 'CreditCollection table'::text; END IF;
  IF to_regclass('public."StockEntry"')       IS NULL THEN missing := missing || 'StockEntry table'::text;       END IF;
  IF to_regclass('public."AuditLog"')         IS NULL THEN missing := missing || 'AuditLog table'::text;         END IF;
  IF (SELECT count(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'Order'
        AND column_name IN ('channel', 'deliveryFee', 'discount', 'discountCode', 'freeDelivery',
                            'subtotal', 'unitPrice')) < 7
  THEN missing := missing || 'Order columns'::text; END IF;
  IF (SELECT count(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'Sale'
        AND column_name IN ('b2bClientId', 'channel')) < 2
  THEN missing := missing || 'Sale columns'::text; END IF;

  IF cardinality(missing) > 0 THEN
    RAISE WARNING 'Migration NOT recorded. Missing: %', array_to_string(missing, ', ');
    RETURN;
  END IF;

  INSERT INTO "_prisma_migrations"
    ("id", "checksum", "finished_at", "migration_name", "started_at", "applied_steps_count")
  SELECT gen_random_uuid()::text,
         '69e861c66125204a3b27e701fe4e6f9d2eb377fb9d6b71a74f9c98f4fbdd204d',
         now(), '20261212120000_portal_ledger_stock_audit', now(), 1
  WHERE NOT EXISTS (
    SELECT 1 FROM "_prisma_migrations" m
    WHERE m.migration_name = '20261212120000_portal_ledger_stock_audit' AND m.rolled_back_at IS NULL
  );
END $$;

-- 3. Checklist. Expected: 7 | 2 | true | true | true | true
SELECT
  (SELECT count(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'Order'
      AND column_name IN ('channel', 'deliveryFee', 'discount', 'discountCode', 'freeDelivery',
                          'subtotal', 'unitPrice')) AS "order_columns (want 7)",
  (SELECT count(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'Sale'
      AND column_name IN ('b2bClientId', 'channel')) AS "sale_columns (want 2)",
  to_regclass('public."CreditCollection"') IS NOT NULL AS "collections_table",
  to_regclass('public."StockEntry"')       IS NOT NULL AS "stock_table",
  to_regclass('public."AuditLog"')         IS NOT NULL AS "history_table",
  EXISTS (SELECT 1 FROM "_prisma_migrations"
          WHERE migration_name = '20261212120000_portal_ledger_stock_audit'
            AND rolled_back_at IS NULL) AS "migration_recorded";
