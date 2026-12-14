ALTER TABLE "products"
  ALTER COLUMN "wholesale_price" TYPE DECIMAL(17, 5),
  ALTER COLUMN "semi_wholesale_price" TYPE DECIMAL(17, 5),
  ALTER COLUMN "retail_price" TYPE DECIMAL(17, 5);

ALTER TABLE "quotation_lines"
  ALTER COLUMN "unit_price" TYPE DECIMAL(18, 5);
