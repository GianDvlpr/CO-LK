CREATE TABLE "ai_prompt_templates" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_prompt_templates_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ai_prompt_templates_user_id_name_key" ON "ai_prompt_templates"("user_id", "name");
CREATE INDEX "ai_prompt_templates_company_id_user_id_updated_at_idx" ON "ai_prompt_templates"("company_id", "user_id", "updated_at");

ALTER TABLE "ai_prompt_templates"
ADD CONSTRAINT "ai_prompt_templates_company_id_fkey"
FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ai_prompt_templates"
ADD CONSTRAINT "ai_prompt_templates_user_id_fkey"
FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
