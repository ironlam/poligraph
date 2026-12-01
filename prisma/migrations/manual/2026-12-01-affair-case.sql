-- Dossier commun (#1479, lot 1) : table AffairCase et colonne Affair.caseId.
--
-- Migration additive : une table neuve, une colonne nullable, aucune donnée écrite.
-- Le diff Prisma porte aussi DROP INDEX "SearchEmbedding_embedding_hnsw_idx" : ne PAS passer par
-- db:push. Appliquer ce fichier, avec une sauvegarde pg_dump :
--   npx prisma db execute --file prisma/migrations/manual/2026-12-01-affair-case.sql
-- (utilise DIRECT_URL).
-- Appliqué : 2026-12-01 (production), après pg_dump.
--
-- À appliquer AVANT de déployer le code : le client Prisma régénéré lit "caseId" sur chaque
-- requête Affair sans select.
--
-- L'index sur "Affair" est posé sans CONCURRENTLY : la table compte environ 600 lignes
-- (mesuré le 2026-12-01), le verrou dure quelques millisecondes.
--
-- Pas de reprise : aucune affaire n'avait de linkedAffairId au 2026-12-01.
-- Table lue par l'admin et le rendu serveur (Prisma en `postgres`). La RLS est posée par l'event
-- trigger enable_rls_on_create ; le ALTER ci-dessous est redondant s'il l'a déjà fait. Aucune
-- politique pour `anon`.

BEGIN;

-- CreateTable
CREATE TABLE "AffairCase" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AffairCase_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AffairCase_slug_key" ON "AffairCase"("slug");

-- AlterTable
ALTER TABLE "Affair" ADD COLUMN "caseId" TEXT;

-- CreateIndex
CREATE INDEX "Affair_caseId_idx" ON "Affair"("caseId");

-- AddForeignKey
ALTER TABLE "Affair" ADD CONSTRAINT "Affair_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "AffairCase"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AffairCase" ENABLE ROW LEVEL SECURITY;

COMMIT;
