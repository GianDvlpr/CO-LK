CREATE TYPE "CustomerTier" AS ENUM ('WHOLESALE', 'SEMI_WHOLESALE', 'RETAIL');
ALTER TABLE "customers" ADD COLUMN "price_tier" "CustomerTier";
ALTER TABLE "products"
  ADD COLUMN "wholesale_price" DECIMAL(14,2) CHECK ("wholesale_price" >= 0),
  ADD COLUMN "semi_wholesale_price" DECIMAL(14,2) CHECK ("semi_wholesale_price" >= 0),
  ADD COLUMN "retail_price" DECIMAL(14,2) CHECK ("retail_price" >= 0);

-- Reversión manual (respaldar primero las tarifas y clasificaciones):
-- ALTER TABLE "products" DROP COLUMN "retail_price", DROP COLUMN "semi_wholesale_price", DROP COLUMN "wholesale_price";
-- ALTER TABLE "customers" DROP COLUMN "price_tier";
-- DROP TYPE "CustomerTier";
