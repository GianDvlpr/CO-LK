CREATE TABLE "plant_types" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "normalized_name" TEXT NOT NULL,
    CONSTRAINT "plant_types_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "plant_types_company_id_normalized_name_key" ON "plant_types"("company_id", "normalized_name");
ALTER TABLE "plant_types" ADD CONSTRAINT "plant_types_company_id_fkey"
    FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "_PlantTypeToProduct" (
    "A" UUID NOT NULL,
    "B" UUID NOT NULL,
    CONSTRAINT "_PlantTypeToProduct_AB_pkey" PRIMARY KEY ("A", "B")
);

CREATE INDEX "_PlantTypeToProduct_B_index" ON "_PlantTypeToProduct"("B");
ALTER TABLE "_PlantTypeToProduct" ADD CONSTRAINT "_PlantTypeToProduct_A_fkey"
    FOREIGN KEY ("A") REFERENCES "plant_types"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "_PlantTypeToProduct" ADD CONSTRAINT "_PlantTypeToProduct_B_fkey"
    FOREIGN KEY ("B") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "plant_types" ("id", "company_id", "name", "normalized_name")
SELECT gen_random_uuid(), company."id", types.name, types.name
FROM "companies" company
CROSS JOIN (VALUES
    ('BALERINA'), ('BASS'), ('BOTIN'), ('CABALLERO'), ('CASUAL'), ('COMFORT'),
    ('ENCAJONADO'), ('ESCOLAR'), ('HUELLA'), ('MARCA'), ('MEDIA SUELA'),
    ('MOCASINE'), ('SANDALIA DAMA'), ('TACO'), ('URBANO'), ('VESTIR'), ('YOGUI')
) AS types(name)
ON CONFLICT ("company_id", "normalized_name") DO NOTHING;

-- Para revertir la funcionalidad, conservar el catálogo y sus asignaciones.
-- Retirar las tablas requiere exportar y verificar sus datos por separado.
