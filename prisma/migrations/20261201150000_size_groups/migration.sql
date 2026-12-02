CREATE TYPE "SizeGroup" AS ENUM ('CHILD', 'YOUTH', 'WOMEN', 'MEN', 'STANDARD');

ALTER TABLE "products"
ADD COLUMN "size_group" "SizeGroup" NOT NULL DEFAULT 'STANDARD';

ALTER TABLE "sizes"
ADD COLUMN "size_group" "SizeGroup" NOT NULL DEFAULT 'STANDARD',
ADD COLUMN "numeric_value" INTEGER;

UPDATE "sizes"
SET "numeric_value" = "code"::INTEGER
WHERE "code" ~ '^[0-9]+$';

CREATE UNIQUE INDEX "sizes_company_id_size_group_numeric_value_key"
ON "sizes"("company_id", "size_group", "numeric_value");

WITH grouped_sizes("size_group", "prefix", "minimum", "maximum", "sort_base") AS (
    VALUES
        ('CHILD'::"SizeGroup", 'N', 21, 33, 1000),
        ('YOUTH'::"SizeGroup", 'J', 34, 37, 2000),
        ('WOMEN'::"SizeGroup", 'D', 34, 40, 3000),
        ('MEN'::"SizeGroup", 'C', 38, 43, 4000)
)
INSERT INTO "sizes" ("id", "company_id", "code", "name", "size_group", "numeric_value", "sort_order")
SELECT
    gen_random_uuid(),
    company."id",
    definition."prefix" || value::TEXT,
    value::TEXT,
    definition."size_group",
    value,
    definition."sort_base" + value
FROM "companies" company
CROSS JOIN grouped_sizes definition
CROSS JOIN LATERAL generate_series(definition."minimum", definition."maximum") value
ON CONFLICT ("company_id", "code") DO NOTHING;
