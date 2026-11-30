ALTER TABLE "users"
ADD COLUMN "theme_mode" VARCHAR(10) NOT NULL DEFAULT 'dark',
ADD COLUMN "theme_palette" VARCHAR(20) NOT NULL DEFAULT 'green';

ALTER TABLE "users"
ADD CONSTRAINT "users_theme_mode_check" CHECK ("theme_mode" IN ('light', 'dark')),
ADD CONSTRAINT "users_theme_palette_check" CHECK ("theme_palette" IN ('green', 'purple', 'pink', 'violet'));
