-- Temps de parole relevés par l'Arcom (fichiers publiés sur data.gouv.fr, Licence Ouverte 2.0).
-- À appliquer en production AVANT le déploiement du code qui lit ces tables : la fiche d'une
-- personnalité et la page des candidats à la présidentielle les interrogent (le code tolère leur
-- absence, mais n'affiche alors rien).
--   npx prisma db execute --file prisma/migrations/20270102090000_add_speaking_time/migration.sql
-- Purement additif : trois nouvelles tables et deux nouveaux types, aucune table existante touchée.
-- RLS activée sans politique : aucun accès par les clés anon ou authenticated (Prisma contourne).
BEGIN;
SET LOCAL lock_timeout = '5s';

-- CreateEnum
CREATE TYPE "SpeakingTimeReleaseKind" AS ENUM ('MONTHLY', 'CAMPAIGN');

-- CreateEnum
CREATE TYPE "SpeakingTimeCategory" AS ENUM ('PAROLE', 'CANDIDAT', 'SOUTIENS', 'ANTENNE');

-- CreateTable
CREATE TABLE "SpeakingTimeRelease" (
    "id" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "datasetId" TEXT NOT NULL,
    "datasetSlug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "kind" "SpeakingTimeReleaseKind" NOT NULL,
    "electionSlug" TEXT,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "publishedAt" TIMESTAMP(3) NOT NULL,
    "checksum" TEXT NOT NULL,
    "rowCount" INTEGER NOT NULL,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SpeakingTimeRelease_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SpeakingTimePerson" (
    "personKey" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "politicianId" TEXT,
    "linkStatus" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SpeakingTimePerson_pkey" PRIMARY KEY ("personKey")
);

-- CreateTable
CREATE TABLE "SpeakingTime" (
    "id" TEXT NOT NULL,
    "releaseId" TEXT NOT NULL,
    "personKey" TEXT NOT NULL,
    "affiliation" TEXT,
    "service" TEXT NOT NULL,
    "programType" TEXT,
    "category" "SpeakingTimeCategory" NOT NULL,
    "seconds" INTEGER NOT NULL,

    CONSTRAINT "SpeakingTime_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SpeakingTimeRelease_resourceId_key" ON "SpeakingTimeRelease"("resourceId");

-- CreateIndex
CREATE INDEX "SpeakingTimeRelease_kind_periodEnd_idx" ON "SpeakingTimeRelease"("kind", "periodEnd");

-- CreateIndex
CREATE INDEX "SpeakingTimeRelease_electionSlug_periodStart_periodEnd_idx" ON "SpeakingTimeRelease"("electionSlug", "periodStart", "periodEnd");

-- CreateIndex
CREATE INDEX "SpeakingTimePerson_politicianId_idx" ON "SpeakingTimePerson"("politicianId");

-- CreateIndex
CREATE INDEX "SpeakingTime_releaseId_idx" ON "SpeakingTime"("releaseId");

-- CreateIndex
CREATE INDEX "SpeakingTime_personKey_releaseId_idx" ON "SpeakingTime"("personKey", "releaseId");

-- AddForeignKey
ALTER TABLE "SpeakingTimePerson" ADD CONSTRAINT "SpeakingTimePerson_politicianId_fkey" FOREIGN KEY ("politicianId") REFERENCES "Politician"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpeakingTime" ADD CONSTRAINT "SpeakingTime_releaseId_fkey" FOREIGN KEY ("releaseId") REFERENCES "SpeakingTimeRelease"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpeakingTime" ADD CONSTRAINT "SpeakingTime_personKey_fkey" FOREIGN KEY ("personKey") REFERENCES "SpeakingTimePerson"("personKey") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "SpeakingTimeRelease" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SpeakingTimePerson" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SpeakingTime" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE "SpeakingTimeRelease" FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE "SpeakingTimePerson" FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE "SpeakingTime" FROM PUBLIC, anon, authenticated;

COMMIT;
