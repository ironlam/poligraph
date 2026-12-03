-- À appliquer avant le déploiement, sans db:push ni reprise des données.
-- Références choisies par un humain, table privée lue uniquement par le serveur.
-- Aucun montant calculé ni règle d'indexation. Aucun contexte validé automatiquement.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE TABLE "FactCheckFinancialContext" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "factCheckId" TEXT NOT NULL REFERENCES "FactCheck"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "politicianId" TEXT NOT NULL REFERENCES "Politician"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "declarationId" TEXT NOT NULL REFERENCES "Declaration"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "topic" TEXT NOT NULL CHECK ("topic" IN ('PATRIMOINE', 'REVENUS', 'INDEMNITES')),
  "periodStartYear" INTEGER NOT NULL,
  "periodEndYear" INTEGER NOT NULL,
  "rationale" TEXT NOT NULL,
  "reviewedAt" TIMESTAMP(3) NOT NULL,
  "reviewedBy" TEXT NOT NULL,
  "reviewedClaimText" TEXT NOT NULL,
  "reviewedHatvpUrl" TEXT NOT NULL,
  "reviewedPdfUrl" TEXT NOT NULL,
  "reviewedDeclarationType" "DeclarationType" NOT NULL,
  "reviewedDeclarationYear" INTEGER NOT NULL,
  CHECK ("periodStartYear" >= 1900 AND "periodEndYear" <= 2100 AND "periodStartYear" <= "periodEndYear"),
  UNIQUE ("factCheckId", "declarationId")
);
CREATE INDEX "FactCheckFinancialContext_factCheckId_politicianId_idx" ON "FactCheckFinancialContext"("factCheckId", "politicianId");
CREATE INDEX "FactCheckFinancialContext_politicianId_idx" ON "FactCheckFinancialContext"("politicianId");
CREATE INDEX "FactCheckFinancialContext_declarationId_idx" ON "FactCheckFinancialContext"("declarationId");
ALTER TABLE "FactCheckFinancialContext" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "FactCheckFinancialContext" FROM PUBLIC, anon, authenticated;
COMMIT;
