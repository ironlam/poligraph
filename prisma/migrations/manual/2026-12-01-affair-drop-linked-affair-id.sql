-- Dossier commun (#1479, lot 3) : retrait de Affair.linkedAffairId, remplacé par Affair.caseId.
--
-- DESTRUCTIF, en deux temps. NON APPLIQUÉ.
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

-- Garde : refuse de supprimer si une valeur est apparue depuis la mesure.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Affair" WHERE "linkedAffairId" IS NOT NULL) THEN
    RAISE EXCEPTION 'linkedAffairId porte encore des valeurs : migration annulée';
  END IF;
END $$;

ALTER TABLE "Affair" DROP CONSTRAINT IF EXISTS "Affair_linkedAffairId_fkey";
DROP INDEX IF EXISTS "Affair_linkedAffairId_idx";
ALTER TABLE "Affair" DROP COLUMN IF EXISTS "linkedAffairId";

COMMIT;
