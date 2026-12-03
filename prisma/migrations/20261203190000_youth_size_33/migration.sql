INSERT INTO "sizes" ("id", "company_id", "code", "name", "size_group", "numeric_value", "sort_order")
SELECT gen_random_uuid(), "id", 'J33', '33', 'YOUTH', 33, 2033
FROM "companies"
ON CONFLICT ("company_id", "code") DO NOTHING;

-- Reversión manual: retira únicamente las tallas insertadas por esta
-- migración después de verificar que ninguna variante las referencia.
