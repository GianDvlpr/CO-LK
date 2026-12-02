CREATE TYPE "ComponentMaterial" AS ENUM ('PVC', 'TR', 'PU', 'EVA');

ALTER TABLE "inventory_items"
ADD COLUMN "component_material" "ComponentMaterial";
