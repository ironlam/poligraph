-- Déclarations que la HATVP liste comme déposées et pas encore publiées : une date de dépôt, sans
-- document ni contenu. Table additive, réécrite par sync:hatvp.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE "HatvpPendingDeclaration" (
    "id" TEXT NOT NULL,
    "politicianId" TEXT NOT NULL,
    "type" "DeclarationType" NOT NULL,
    "depositedAt" DATE NOT NULL,
    "hatvpUrl" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HatvpPendingDeclaration_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "HatvpPendingDeclaration_politicianId_type_depositedAt_key"
    ON "HatvpPendingDeclaration"("politicianId", "type", "depositedAt");

ALTER TABLE "HatvpPendingDeclaration"
    ADD CONSTRAINT "HatvpPendingDeclaration_politicianId_fkey"
    FOREIGN KEY ("politicianId") REFERENCES "Politician"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

-- SEC-03: read and written by the application only.
ALTER TABLE "HatvpPendingDeclaration" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE "HatvpPendingDeclaration" FROM PUBLIC, anon, authenticated;

COMMIT;
