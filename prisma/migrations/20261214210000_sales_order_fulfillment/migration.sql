CREATE TYPE "SalesOrderFulfillment" AS ENUM ('FROM_STOCK', 'TO_PRODUCE');

ALTER TABLE "sales_orders" ADD COLUMN "fulfillment" "SalesOrderFulfillment" NOT NULL DEFAULT 'FROM_STOCK';
