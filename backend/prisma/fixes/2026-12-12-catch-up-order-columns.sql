-- Catch-up for the production database (Neon), 12 Dec 2026.
--
-- Symptom (Render log):
--   The column `Order.email` does not exist in the current database.
-- on every prisma.order.findMany() (orders list, dashboard).
--
-- Cause: the Render build ran `prisma generate && tsc` only; nothing applied
-- prisma/migrations. Production's "_prisma_migrations" table records only
-- 20260406135343_add_sales_and_audit_fields. The June tables (Enquiry,
-- B2BClient) were created some other way; the Oct/Nov changes never were.
--
-- This script, pasted whole into the Neon SQL editor and run once:
--   1. creates whatever is missing from the Oct/Nov migrations (safe to rerun;
--      existing rows untouched, old orders read as COD / NOT_REQUIRED);
--   2. records the five unrecorded migrations in "_prisma_migrations", with
--      the checksum Prisma itself computes (SHA-256 of each migration.sql),
--      but ONLY if every table and column they create is really there;
--   3. ends with a one-row checklist.
-- After it, `prisma migrate deploy` sees nothing pending, so deploys can
-- apply future migrations automatically.

-- 1. 20261006000000_add_settings
CREATE TABLE IF NOT EXISTS "Setting" (
    "key"       TEXT NOT NULL,
    "value"     TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT,
    CONSTRAINT "Setting_pkey" PRIMARY KEY ("key")
);

-- 1. 20261104000000_add_order_sale_link
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "saleId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "Order_saleId_key" ON "Order"("saleId");

-- 1. 20261104120000_add_order_payment
DO $$ BEGIN
  CREATE TYPE "OrderPaymentMethod" AS ENUM ('COD', 'FONEPAY');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "PaymentStatus" AS ENUM ('NOT_REQUIRED', 'PENDING', 'VERIFIED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "Order"
  ADD COLUMN IF NOT EXISTS "email" TEXT,
  ADD COLUMN IF NOT EXISTS "paymentMethod" "OrderPaymentMethod" NOT NULL DEFAULT 'COD',
  ADD COLUMN IF NOT EXISTS "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'NOT_REQUIRED',
  ADD COLUMN IF NOT EXISTS "paymentRef" TEXT,
  ADD COLUMN IF NOT EXISTS "paymentProof" TEXT,
  ADD COLUMN IF NOT EXISTS "paymentVerifiedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "paymentVerifiedBy" TEXT;

-- 2. Record the five migrations, if (and only if) their objects all exist.
DO $$
DECLARE
  missing text[] := '{}';
BEGIN
  IF to_regclass('public."Enquiry"')   IS NULL THEN missing := missing || 'Enquiry table'::text;   END IF;
  IF to_regclass('public."B2BClient"') IS NULL THEN missing := missing || 'B2BClient table'::text; END IF;
  IF to_regclass('public."Setting"')   IS NULL THEN missing := missing || 'Setting table'::text;   END IF;
  IF (SELECT count(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'Order'
        AND column_name IN ('email', 'paymentMethod', 'paymentStatus', 'paymentRef', 'paymentProof',
                            'paymentVerifiedAt', 'paymentVerifiedBy', 'saleId')) < 8
  THEN missing := missing || 'Order columns'::text; END IF;

  IF cardinality(missing) > 0 THEN
    RAISE WARNING 'Migrations NOT recorded. Missing: %', array_to_string(missing, ', ');
    RETURN;
  END IF;

  INSERT INTO "_prisma_migrations"
    ("id", "checksum", "finished_at", "migration_name", "started_at", "applied_steps_count")
  SELECT gen_random_uuid()::text, v.checksum, now(), v.name, now(), 1
  FROM (VALUES
    ('20260605000000_add_enquiries',       '90d90298a7bef7bd40b45ecfd7a3aa5773dc5b5cf944fe7b8a4ca11970cb6ac9'),
    ('20260610000000_add_b2b_clients',     'c66548fa0d6120c011c0179f7172e8682c8462fa0057628b6447e90c93f4c1ba'),
    ('20261006000000_add_settings',        '6104dd4ef996331d413a600a29e4c8d3c0932b6956a60b58de81633ef798dc20'),
    ('20261104000000_add_order_sale_link', 'b0dacf2baca1c45dd69c94c7ef4bbd7ce57e9191729aae924b19f30535d87b74'),
    ('20261104120000_add_order_payment',   '3e20c84778ca681512c6377a4bf25e6c9bde4369bc14e83995ea78546bde88f6')
  ) AS v(name, checksum)
  WHERE NOT EXISTS (
    SELECT 1 FROM "_prisma_migrations" m
    WHERE m.migration_name = v.name AND m.rolled_back_at IS NULL
  );
END $$;

-- 3. Checklist. Expected: 8 | true | true | true | 6
SELECT
  (SELECT count(*) FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'Order'
      AND column_name IN ('email', 'paymentMethod', 'paymentStatus', 'paymentRef', 'paymentProof',
                          'paymentVerifiedAt', 'paymentVerifiedBy', 'saleId')) AS "order_columns (want 8)",
  to_regclass('public."Setting"')   IS NOT NULL AS "setting_table",
  to_regclass('public."Enquiry"')   IS NOT NULL AS "enquiry_table",
  to_regclass('public."B2BClient"') IS NOT NULL AS "b2b_table",
  (SELECT count(*) FROM "_prisma_migrations" WHERE rolled_back_at IS NULL) AS "migrations_recorded (want 6)";
