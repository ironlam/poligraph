-- Crédit des portraits (auteur, licence, page du fichier source), exigé par les licences Commons.
-- À appliquer en production AVANT le déploiement du code qui lit ces colonnes : les fiches et les
-- requêtes Prisma sans `select` sur "Politician" les lisent.
--   npx prisma db execute --file prisma/migrations/20261228170000_add_politician_photo_credit/migration.sql
-- Purement additif : quatre colonnes nullables, sans valeur par défaut, aucune réécriture de la table.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE "Politician"
  ADD COLUMN "photoAuthor" TEXT,
  ADD COLUMN "photoLicense" TEXT,
  ADD COLUMN "photoLicenseUrl" TEXT,
  ADD COLUMN "photoPageUrl" TEXT;

COMMIT;
