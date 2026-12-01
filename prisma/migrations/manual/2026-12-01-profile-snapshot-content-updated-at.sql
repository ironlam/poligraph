-- Date of the last real change of a profile's public content (#1528).
-- Nullable, no default: a metadata-only change, no table rewrite. Existing rows stay NULL and
-- readers fall back to Politician.updatedAt until their content changes.
-- Must run before deploying the code that writes it.
-- Run: npx prisma db execute --file prisma/migrations/manual/2026-12-01-profile-snapshot-content-updated-at.sql

ALTER TABLE "PoliticianProfileSnapshot"
  ADD COLUMN IF NOT EXISTS "contentUpdatedAt" TIMESTAMP(3);
