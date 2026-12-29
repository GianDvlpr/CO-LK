CREATE TABLE "guide_vehicles" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "plate" TEXT NOT NULL,
    "description" TEXT,
    "circulation_certificate" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "guide_vehicles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "guide_drivers" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "document_type" TEXT NOT NULL,
    "document_number" TEXT NOT NULL,
    "names" TEXT NOT NULL,
    "surnames" TEXT NOT NULL,
    "license" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "guide_drivers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "guide_vehicles_company_id_plate_key" ON "guide_vehicles"("company_id", "plate");
CREATE UNIQUE INDEX "guide_drivers_company_id_document_type_document_number_key" ON "guide_drivers"("company_id", "document_type", "document_number");

ALTER TABLE "guide_vehicles" ADD CONSTRAINT "guide_vehicles_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "guide_drivers" ADD CONSTRAINT "guide_drivers_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
