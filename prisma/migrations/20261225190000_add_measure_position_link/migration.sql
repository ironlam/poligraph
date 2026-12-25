-- « Autre position sur ce sujet » : lien relu entre deux mesures publiées d'une même candidature.
-- À appliquer en production AVANT le déploiement du code qui lit cette table : la page publique
-- d'une mesure l'interroge.
--   npx prisma db execute --file prisma/migrations/20261225190000_add_measure_position_link/migration.sql
-- Purement additif : une nouvelle table, aucune colonne existante touchée.
-- RLS activée sans politique : aucun accès par les clés anon ou authenticated (Prisma contourne).
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE "MeasurePositionLink" (
    "id" TEXT NOT NULL,
    "firstMeasureId" TEXT NOT NULL,
    "secondMeasureId" TEXT NOT NULL,
    "firstRevisionId" TEXT NOT NULL,
    "secondRevisionId" TEXT NOT NULL,
    "rationale" TEXT NOT NULL,
    "reviewedBy" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MeasurePositionLink_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MeasurePositionLink_firstMeasureId_fkey" FOREIGN KEY ("firstMeasureId")
        REFERENCES "Measure"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MeasurePositionLink_secondMeasureId_fkey" FOREIGN KEY ("secondMeasureId")
        REFERENCES "Measure"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MeasurePositionLink_firstRevisionId_fkey" FOREIGN KEY ("firstRevisionId")
        REFERENCES "MeasureRevision"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "MeasurePositionLink_secondRevisionId_fkey" FOREIGN KEY ("secondRevisionId")
        REFERENCES "MeasureRevision"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "MeasurePositionLink_firstMeasureId_secondMeasureId_key"
    ON "MeasurePositionLink"("firstMeasureId", "secondMeasureId");
CREATE INDEX "MeasurePositionLink_secondMeasureId_idx" ON "MeasurePositionLink"("secondMeasureId");

ALTER TABLE "MeasurePositionLink" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE "MeasurePositionLink" FROM PUBLIC, anon, authenticated;

COMMIT;
