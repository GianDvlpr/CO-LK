CREATE TABLE "production_operators" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "production_operators_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "production_operators_company_id_name_key" ON "production_operators"("company_id", "name");
CREATE INDEX "production_operators_company_id_active_name_idx" ON "production_operators"("company_id", "active", "name");

ALTER TABLE "production_operators"
ADD CONSTRAINT "production_operators_company_id_fkey"
FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
