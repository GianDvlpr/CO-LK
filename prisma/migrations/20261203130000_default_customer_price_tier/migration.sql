BEGIN;
ALTER TABLE "customers" ALTER COLUMN "price_tier" SET DEFAULT 'SEMI_WHOLESALE';
UPDATE "customers" SET "price_tier" = 'SEMI_WHOLESALE' WHERE "price_tier" IS NULL;
ALTER TABLE "customers" ALTER COLUMN "price_tier" SET NOT NULL;
COMMIT;

-- Reversión del esquema: ALTER TABLE "customers" ALTER COLUMN "price_tier" DROP NOT NULL, ALTER COLUMN "price_tier" DROP DEFAULT;
