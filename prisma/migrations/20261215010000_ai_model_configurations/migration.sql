CREATE TABLE "ai_model_configurations" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "provider" VARCHAR(20) NOT NULL,
    "model" VARCHAR(200) NOT NULL,
    "label" VARCHAR(150) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_model_configurations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ai_model_configurations_company_id_provider_model_key"
ON "ai_model_configurations"("company_id", "provider", "model");

CREATE INDEX "ai_model_configurations_company_id_active_provider_idx"
ON "ai_model_configurations"("company_id", "active", "provider");

ALTER TABLE "ai_model_configurations"
ADD CONSTRAINT "ai_model_configurations_company_id_fkey"
FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
