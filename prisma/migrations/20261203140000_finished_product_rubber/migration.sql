ALTER TYPE "ComponentMaterial" ADD VALUE 'RB';

-- Reversión manual si ninguna fila usa RB. Si hay filas con RB, la conversión
-- falla y la transacción conserva el enum y los datos.
-- BEGIN;
-- ALTER TYPE "ComponentMaterial" RENAME TO "ComponentMaterial_with_rb";
-- CREATE TYPE "ComponentMaterial" AS ENUM ('PVC', 'TR', 'PU', 'EVA');
-- ALTER TABLE "products" ALTER COLUMN "material" TYPE "ComponentMaterial"
--   USING ("material"::text::"ComponentMaterial");
-- ALTER TABLE "inventory_items" ALTER COLUMN "component_material" TYPE "ComponentMaterial"
--   USING ("component_material"::text::"ComponentMaterial");
-- DROP TYPE "ComponentMaterial_with_rb";
-- COMMIT;
