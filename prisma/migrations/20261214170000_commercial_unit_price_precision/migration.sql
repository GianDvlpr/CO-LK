ALTER TABLE "sale_lines"
  ALTER COLUMN "unit_price" TYPE DECIMAL(18, 5);

ALTER TABLE "sales_order_lines"
  ALTER COLUMN "unit_price" TYPE DECIMAL(18, 5);
