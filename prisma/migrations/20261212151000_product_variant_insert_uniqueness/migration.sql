CREATE UNIQUE INDEX "product_variants_combination_key"
ON "product_variants" (
    "product_id",
    "size_id",
    "color_id",
    COALESCE("secondary_color_id", '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE("insert_code", '')
);

DROP INDEX "product_variants_color_pair_key";
