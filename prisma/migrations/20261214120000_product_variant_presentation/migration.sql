ALTER TABLE "product_variants" ADD COLUMN "presentation_code" TEXT;

CREATE UNIQUE INDEX "product_variants_presentation_combination_key"
ON "product_variants" (
    "product_id",
    "size_id",
    "color_id",
    COALESCE("secondary_color_id", '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE("insert_code", ''),
    "heel_polished",
    COALESCE("presentation_code", '')
);

DROP INDEX "product_variants_finish_combination_key";

-- Para revertir, restaurar el índice anterior antes de retirar la columna.
-- La restauración falla si dos variantes se distinguen por su presentación.
