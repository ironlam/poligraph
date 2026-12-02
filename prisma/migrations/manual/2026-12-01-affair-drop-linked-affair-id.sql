-- Dossier commun (#1479, lot 3) : retrait de Affair.linkedAffairId, remplacé par Affair.caseId.
--
-- DESTRUCTIF, en deux temps. Appliqué : 2026-12-01 (production), après déploiement de 18a7147c
-- et sauvegarde de la seule table Affair.
-- 1. Déployer d'abord le code du lot 3 : il ne lit ni n'écrit plus cette colonne. Le code
--    actuellement en production la lit encore, la retirer avant ferait échouer ses requêtes.
-- 2. Ensuite seulement, après validation explicite, avec une sauvegarde ciblée :
--      npx prisma db execute --file prisma/migrations/manual/2026-12-01-affair-drop-linked-affair-id.sql
--    (utilise DIRECT_URL).
--
-- Le diff Prisma porte aussi DROP INDEX "SearchEmbedding_embedding_hnsw_idx" : ne PAS passer
-- par db:push.
-- La colonne est vide (0 ligne au 2026-12-01) : rien n'est perdu.

BEGIN;

-- Garde : la contrainte est vérifiée sur toutes les lignes à sa création. Une seule valeur
-- non nulle fait échouer la transaction entière, et rien n'est supprimé. Elle disparaît ensuite
-- avec la colonne.
ALTER TABLE "Affair" ADD CONSTRAINT "Affair_linkedAffairId_vide" CHECK ("linkedAffairId" IS NULL);

ALTER TABLE "Affair" DROP CONSTRAINT IF EXISTS "Affair_linkedAffairId_fkey";
DROP INDEX IF EXISTS "Affair_linkedAffairId_idx";
ALTER TABLE "Affair" DROP COLUMN IF EXISTS "linkedAffairId";

COMMIT;
