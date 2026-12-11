INSERT INTO "sizes" ("id", "company_id", "code", "name", "size_group", "numeric_value", "sort_order")
SELECT gen_random_uuid(), company."id", 'B' || size_number, size_number::TEXT, 'BABY', size_number, size_number
FROM "companies" company
CROSS JOIN generate_series(20, 26) AS series(size_number)
ON CONFLICT ("company_id", "size_group", "numeric_value") DO NOTHING;

-- Para revertir los datos, verificar que ninguna variante ni producto usa BABY
-- antes de retirar las tallas de este rango. El enum puede quedar disponible.
