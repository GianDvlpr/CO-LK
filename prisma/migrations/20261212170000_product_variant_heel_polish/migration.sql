ALTER TABLE "product_variants"
    ADD COLUMN "heel_polished" BOOLEAN NOT NULL DEFAULT false;

CREATE UNIQUE INDEX "product_variants_finish_combination_key"
ON "product_variants" (
    "product_id",
    "size_id",
    "color_id",
    COALESCE("secondary_color_id", '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE("insert_code", ''),
    "heel_polished"
);

DROP INDEX "product_variants_combination_key";

-- Reversión manual: volver a crear el índice de combinación anterior en una
-- transacción antes de retirar el índice nuevo y la columna. Si dos variantes
-- se distinguen por el acabado, la creación del índice anterior falla.
