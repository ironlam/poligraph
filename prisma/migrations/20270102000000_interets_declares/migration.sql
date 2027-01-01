-- Intérêts déclarés : déports des deux assemblées, répertoire HATVP rattaché aux dossiers,
-- organisations citées dans les amendements (dictionnaire relu).
-- À appliquer en production AVANT le déploiement du code qui lit ces tables : la fiche d'un élu et
-- la page d'un dossier les interrogent au build.
--   npx prisma db execute --file prisma/migrations/20270102000000_interets_declares/migration.sql
-- Purement additif : cinq tables, une séquence, un enum, une colonne nullable sur "Amendment".
-- RLS activée sans politique : aucun accès par les clés anon ou authenticated (Prisma contourne).
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE SEQUENCE "poligraph_organization_seq";
REVOKE ALL PRIVILEGES ON SEQUENCE "poligraph_organization_seq" FROM PUBLIC, anon, authenticated;

CREATE TYPE "OrganizationAliasStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED');

ALTER TABLE "Amendment" ADD COLUMN     "authorActeurRef" TEXT;

CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "publicId" TEXT NOT NULL DEFAULT ('OR-'::text || lpad((nextval('poligraph_organization_seq'::regclass))::text, 6, '0'::text)),
    "name" TEXT NOT NULL,
    "nationalIdType" TEXT,
    "nationalId" TEXT,
    "hatvpCategory" TEXT,
    "hatvpFirstPublishedAt" TIMESTAMP(3),
    "hatvpGoneAt" TIMESTAMP(3),
    "inHatvpRegistry" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "InterestActivity" (
    "id" TEXT NOT NULL,
    "ficheId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "object" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "exerciseStart" DATE,
    "exerciseEnd" DATE,
    "dossierId" TEXT,
    "linkRule" TEXT NOT NULL,
    "goneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InterestActivity_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "OrganizationAlias" (
    "id" TEXT NOT NULL,
    "normalized" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "status" "OrganizationAliasStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedAt" TIMESTAMP(3),
    "reviewedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrganizationAlias_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AmendmentOrganizationCitation" (
    "id" TEXT NOT NULL,
    "amendmentId" TEXT NOT NULL,
    "aliasId" TEXT NOT NULL,
    "excerpt" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AmendmentOrganizationCitation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ParliamentaryDeport" (
    "id" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "chamber" "Chamber" NOT NULL,
    "politicianId" TEXT,
    "declaredName" TEXT NOT NULL,
    "declaredOn" DATE NOT NULL,
    "target" TEXT NOT NULL,
    "scope" TEXT,
    "reading" TEXT,
    "instance" TEXT,
    "sourceUrl" TEXT NOT NULL,
    "goneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ParliamentaryDeport_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "_OrganizationToOrganizationAlias" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_OrganizationToOrganizationAlias_AB_pkey" PRIMARY KEY ("A","B")
);

CREATE UNIQUE INDEX "Organization_publicId_key" ON "Organization"("publicId");

CREATE INDEX "Organization_name_idx" ON "Organization"("name");

CREATE UNIQUE INDEX "Organization_nationalIdType_nationalId_key" ON "Organization"("nationalIdType", "nationalId");

CREATE UNIQUE INDEX "InterestActivity_ficheId_key" ON "InterestActivity"("ficheId");

CREATE INDEX "InterestActivity_dossierId_idx" ON "InterestActivity"("dossierId");

CREATE INDEX "InterestActivity_organizationId_idx" ON "InterestActivity"("organizationId");

CREATE UNIQUE INDEX "OrganizationAlias_normalized_key" ON "OrganizationAlias"("normalized");

CREATE INDEX "OrganizationAlias_status_idx" ON "OrganizationAlias"("status");

CREATE INDEX "AmendmentOrganizationCitation_aliasId_idx" ON "AmendmentOrganizationCitation"("aliasId");

CREATE UNIQUE INDEX "AmendmentOrganizationCitation_amendmentId_aliasId_key" ON "AmendmentOrganizationCitation"("amendmentId", "aliasId");

CREATE UNIQUE INDEX "ParliamentaryDeport_sourceKey_key" ON "ParliamentaryDeport"("sourceKey");

CREATE INDEX "ParliamentaryDeport_politicianId_idx" ON "ParliamentaryDeport"("politicianId");

CREATE INDEX "_OrganizationToOrganizationAlias_B_index" ON "_OrganizationToOrganizationAlias"("B");

CREATE INDEX "Amendment_authorActeurRef_idx" ON "Amendment"("authorActeurRef");

ALTER TABLE "InterestActivity" ADD CONSTRAINT "InterestActivity_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "InterestActivity" ADD CONSTRAINT "InterestActivity_dossierId_fkey" FOREIGN KEY ("dossierId") REFERENCES "LegislativeDossier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AmendmentOrganizationCitation" ADD CONSTRAINT "AmendmentOrganizationCitation_amendmentId_fkey" FOREIGN KEY ("amendmentId") REFERENCES "Amendment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AmendmentOrganizationCitation" ADD CONSTRAINT "AmendmentOrganizationCitation_aliasId_fkey" FOREIGN KEY ("aliasId") REFERENCES "OrganizationAlias"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ParliamentaryDeport" ADD CONSTRAINT "ParliamentaryDeport_politicianId_fkey" FOREIGN KEY ("politicianId") REFERENCES "Politician"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "_OrganizationToOrganizationAlias" ADD CONSTRAINT "_OrganizationToOrganizationAlias_A_fkey" FOREIGN KEY ("A") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "_OrganizationToOrganizationAlias" ADD CONSTRAINT "_OrganizationToOrganizationAlias_B_fkey" FOREIGN KEY ("B") REFERENCES "OrganizationAlias"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER SEQUENCE "poligraph_organization_seq" OWNED BY "Organization"."publicId";

ALTER TABLE "Organization" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "InterestActivity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "OrganizationAlias" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AmendmentOrganizationCitation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ParliamentaryDeport" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "_OrganizationToOrganizationAlias" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE "Organization", "InterestActivity", "OrganizationAlias",
  "AmendmentOrganizationCitation", "ParliamentaryDeport", "_OrganizationToOrganizationAlias"
  FROM PUBLIC, anon, authenticated;

COMMIT;
