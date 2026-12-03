-- Listes régionales (Territoires v2, lot E, D32) : tables RegionalList et RegionalListMember.
--
-- Migration additive : deux tables neuves, aucune colonne ajoutée ni modifiée ailleurs, aucune
-- donnée écrite. Les clés étrangères vers "Election", "Candidacy" et "Politician" partent de
-- tables vides : leur pose ne lit aucune ligne.
--
-- Le diff Prisma contre la base porte aussi DROP INDEX "SearchEmbedding_embedding_hnsw_idx" :
-- ne PAS passer par db:push. Appliquer ce fichier, avec une sauvegarde pg_dump :
--   npx prisma db execute --file prisma/migrations/manual/2026-12-03-regional-lists.sql
-- (utilise DIRECT_URL).
-- Appliqué : 2026-12-03 (production), sans pg_dump : le client local (16) ne lit pas le
-- serveur (17). Deux tables vides, aucune donnée existante touchée.
--
-- Aucun code ne lit encore ces tables : l'ordre entre ce fichier et le déploiement est libre.
-- Elles restent vides jusqu'à l'importeur des candidatures de 2028.
--
-- Tables lues par l'admin et le rendu serveur (Prisma en `postgres`). La RLS est posée par l'event
-- trigger enable_rls_on_create ; les ALTER ci-dessous sont redondants s'il l'a déjà fait. Aucune
-- politique pour `anon`.

BEGIN;

-- CreateTable
CREATE TABLE "RegionalList" (
    "id" TEXT NOT NULL,
    "electionId" TEXT NOT NULL,
    "regionCode" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "panelNumber" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "nuanceCode" TEXT,
    "candidacyId" TEXT NOT NULL,
    "seats" INTEGER,
    "sourceUrl" TEXT NOT NULL,
    "sourceDate" DATE NOT NULL,
    "publicationStatus" "PublicationStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RegionalList_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RegionalListMember" (
    "id" TEXT NOT NULL,
    "listId" TEXT NOT NULL,
    "sectionCode" TEXT NOT NULL,
    "sectionLabel" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "lastName" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "gender" TEXT NOT NULL,
    "isHead" BOOLEAN NOT NULL DEFAULT false,
    "politicianId" TEXT,
    "isElected" BOOLEAN,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RegionalListMember_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RegionalList_electionId_regionCode_round_panelNumber_key" ON "RegionalList"("electionId", "regionCode", "round", "panelNumber");

-- CreateIndex
CREATE UNIQUE INDEX "RegionalList_candidacyId_round_key" ON "RegionalList"("candidacyId", "round");

-- CreateIndex
CREATE INDEX "RegionalListMember_politicianId_idx" ON "RegionalListMember"("politicianId");

-- CreateIndex
CREATE UNIQUE INDEX "RegionalListMember_listId_sectionCode_position_key" ON "RegionalListMember"("listId", "sectionCode", "position");

-- AddForeignKey
ALTER TABLE "RegionalList" ADD CONSTRAINT "RegionalList_electionId_fkey" FOREIGN KEY ("electionId") REFERENCES "Election"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RegionalList" ADD CONSTRAINT "RegionalList_candidacyId_fkey" FOREIGN KEY ("candidacyId") REFERENCES "Candidacy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RegionalListMember" ADD CONSTRAINT "RegionalListMember_listId_fkey" FOREIGN KEY ("listId") REFERENCES "RegionalList"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RegionalListMember" ADD CONSTRAINT "RegionalListMember_politicianId_fkey" FOREIGN KEY ("politicianId") REFERENCES "Politician"("id") ON DELETE SET NULL ON UPDATE CASCADE;


ALTER TABLE "RegionalList" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RegionalListMember" ENABLE ROW LEVEL SECURITY;

COMMIT;
