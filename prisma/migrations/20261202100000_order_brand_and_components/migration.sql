ALTER TABLE "sales_orders"
ADD COLUMN "customer_brand_id" UUID;

ALTER TABLE "sales_order_lines"
ADD COLUMN "fence_item_id" UUID,
ADD COLUMN "toe_insert_item_id" UUID,
ADD COLUMN "heel_insert_item_id" UUID;

CREATE INDEX "sales_orders_customer_brand_id_idx" ON "sales_orders"("customer_brand_id");
CREATE INDEX "sales_order_lines_fence_item_id_idx" ON "sales_order_lines"("fence_item_id");
CREATE INDEX "sales_order_lines_toe_insert_item_id_idx" ON "sales_order_lines"("toe_insert_item_id");
CREATE INDEX "sales_order_lines_heel_insert_item_id_idx" ON "sales_order_lines"("heel_insert_item_id");

ALTER TABLE "sales_orders"
ADD CONSTRAINT "sales_orders_customer_brand_id_fkey"
FOREIGN KEY ("customer_brand_id") REFERENCES "customer_brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "sales_order_lines"
ADD CONSTRAINT "sales_order_lines_fence_item_id_fkey"
FOREIGN KEY ("fence_item_id") REFERENCES "inventory_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "sales_order_lines"
ADD CONSTRAINT "sales_order_lines_toe_insert_item_id_fkey"
FOREIGN KEY ("toe_insert_item_id") REFERENCES "inventory_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "sales_order_lines"
ADD CONSTRAINT "sales_order_lines_heel_insert_item_id_fkey"
FOREIGN KEY ("heel_insert_item_id") REFERENCES "inventory_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
