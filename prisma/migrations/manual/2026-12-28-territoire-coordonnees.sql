-- Coordonnées officielles du siège d'une commune, d'un département ou d'une région
-- (TerritoireCoordonnees), lues dans l'Annuaire de l'administration.
--
-- Migration additive : une table neuve, aucune colonne existante touchée. Réutilise
-- l'énumération "RepereTerritoryType", déjà en base.
-- NON APPLIQUÉE. À relire avant application :
--   npx prisma db execute --file prisma/migrations/manual/2026-12-28-territoire-coordonnees.sql
-- (utilise DIRECT_URL).
-- Le lecteur tolère l'absence de la table (isMissingTableError) : le code peut partir avant ce
-- fichier, le bloc « Agir » garde alors son texte général.
-- Remplissage ensuite par : npm run sync:coordonnees (aperçu), puis npm run sync:coordonnees -- --write
--
-- La RLS est posée à la création par l'event trigger enable_rls_on_create ; le ALTER ci-dessous
-- est redondant et sans effet si elle l'est déjà. Toutes les lignes sont des données publiques
-- sous Licence Ouverte : la politique les ouvre en lecture à `anon`.

-- CreateTable
CREATE TABLE "TerritoireCoordonnees" (
    "territoryType" "RepereTerritoryType" NOT NULL,
    "territoryCode" TEXT NOT NULL,
    "ficheId" TEXT NOT NULL,
    "fiche" JSONB NOT NULL,
    "sourceModifiedAt" TIMESTAMP(3) NOT NULL,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TerritoireCoordonnees_pkey" PRIMARY KEY ("territoryType", "territoryCode")
);

ALTER TABLE "TerritoireCoordonnees" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anon_read_territoire_coordonnees"
  ON "TerritoireCoordonnees" FOR SELECT TO anon
  USING (true);
