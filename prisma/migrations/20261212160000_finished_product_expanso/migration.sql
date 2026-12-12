ALTER TYPE "ComponentMaterial" ADD VALUE 'EXP';

-- Reversión manual cuando ninguna fila usa EXP. Si alguna lo usa, la
-- conversión falla y la transacción conserva el tipo y sus datos.
-- BEGIN;
-- ALTER TYPE "ComponentMaterial" RENAME TO "ComponentMaterial_with_exp";
-- CREATE TYPE "ComponentMaterial" AS ENUM ('PVC', 'TR', 'PU', 'EVA', 'RB');
-- ALTER TABLE "products" ALTER COLUMN "material" TYPE "ComponentMaterial"
--   USING ("material"::text::"ComponentMaterial");
-- ALTER TABLE "inventory_items" ALTER COLUMN "component_material" TYPE "ComponentMaterial"
--   USING ("component_material"::text::"ComponentMaterial");
-- DROP TYPE "ComponentMaterial_with_exp";
-- COMMIT;
