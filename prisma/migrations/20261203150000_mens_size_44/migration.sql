INSERT INTO "sizes" ("id", "company_id", "code", "name", "size_group", "numeric_value", "sort_order")
SELECT gen_random_uuid(), "id", 'C44', '44', 'MEN', 44, 4044
FROM "companies"
ON CONFLICT ("company_id", "code") DO NOTHING;

-- Reversión manual: retira únicamente las tallas insertadas por esta
-- migración después de verificar que ninguna variante las referencia.
