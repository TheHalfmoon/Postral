-- Existing PostgreSQL installations only, before starting RC3 application processes.
-- Fresh Prisma-generated schemas already have the column. Earlier clients ignore it.
ALTER TABLE "AutoPost"
  ADD COLUMN IF NOT EXISTS "intervalMinutes" integer NOT NULL DEFAULT 60
  CHECK ("intervalMinutes" BETWEEN 1 AND 1440);
