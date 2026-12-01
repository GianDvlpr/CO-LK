CREATE TYPE "SalesOrderOrigin" AS ENUM ('MANUAL', 'IMAGE_ALREADY_PRODUCED');

ALTER TABLE "sales_orders"
ADD COLUMN "origin" "SalesOrderOrigin" NOT NULL DEFAULT 'MANUAL';

CREATE TABLE "order_image_imports" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "sales_order_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "source_image_public_id" TEXT NOT NULL,
    "source_image_url" TEXT NOT NULL,
    "source_file_name" TEXT NOT NULL,
    "source_mime_type" TEXT NOT NULL,
    "source_size_bytes" INTEGER NOT NULL,
    "extracted_data" JSONB NOT NULL,
    "confirmed_data" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_image_imports_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "order_image_imports_sales_order_id_key" ON "order_image_imports"("sales_order_id");
CREATE UNIQUE INDEX "order_image_imports_sale_id_key" ON "order_image_imports"("sale_id");
CREATE UNIQUE INDEX "order_image_imports_source_image_public_id_key" ON "order_image_imports"("source_image_public_id");
CREATE INDEX "order_image_imports_company_id_created_at_idx" ON "order_image_imports"("company_id", "created_at");

ALTER TABLE "order_image_imports" ADD CONSTRAINT "order_image_imports_company_id_fkey"
FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "order_image_imports" ADD CONSTRAINT "order_image_imports_created_by_id_fkey"
FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "order_image_imports" ADD CONSTRAINT "order_image_imports_sales_order_id_fkey"
FOREIGN KEY ("sales_order_id") REFERENCES "sales_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "order_image_imports" ADD CONSTRAINT "order_image_imports_sale_id_fkey"
FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
