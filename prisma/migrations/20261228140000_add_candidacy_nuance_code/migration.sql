-- Code de nuance officiel des listes municipales 2026, tel que publié par le ministère.
-- À appliquer en production AVANT le déploiement du code qui lit cette colonne : la page d'une
-- commune l'interroge.
--   npx prisma db execute --file prisma/migrations/20261228140000_add_candidacy_nuance_code/migration.sql
-- Purement additif : une colonne nullable, sans valeur par défaut, aucune réécriture de la table.
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE "Candidacy" ADD COLUMN "nuanceCode" TEXT;

COMMIT;
