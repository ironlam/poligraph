-- Étiquette « effet budgétaire déclaré » d'une révision de mesure : ce que le texte annonce pour
-- les comptes publics, proposé automatiquement puis validé par une personne.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TYPE "MeasureBudgetEffectNature" AS ENUM (
  'DEPENSE_NOUVELLE',
  'ECONOMIE',
  'RECETTE_NOUVELLE',
  'BAISSE_DE_RECETTE',
  'MONTANT_DE_REFERENCE'
);
CREATE TYPE "MeasureBudgetEffectPeriod" AS ENUM ('PAR_AN', 'CUMULE', 'NON_PRECISEE');
CREATE TYPE "MeasureBudgetEffectStatus" AS ENUM ('SUGGESTED', 'APPROVED');

CREATE TABLE "MeasureBudgetEffect" (
    "revisionId" TEXT NOT NULL,
    "nature" "MeasureBudgetEffectNature" NOT NULL,
    "amountEuros" BIGINT,
    "period" "MeasureBudgetEffectPeriod" NOT NULL DEFAULT 'NON_PRECISEE',
    "status" "MeasureBudgetEffectStatus" NOT NULL DEFAULT 'SUGGESTED',
    "method" TEXT NOT NULL,
    "classifierVersion" TEXT NOT NULL,
    "proposedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "reviewedBy" TEXT,
    CONSTRAINT "MeasureBudgetEffect_pkey" PRIMARY KEY ("revisionId"),
    -- A reference amount (threshold, wage, price) is not an amount for public accounts.
    CONSTRAINT "MeasureBudgetEffect_reference_has_no_amount"
      CHECK ("nature" <> 'MONTANT_DE_REFERENCE' OR "amountEuros" IS NULL),
    CONSTRAINT "MeasureBudgetEffect_amount_positive"
      CHECK ("amountEuros" IS NULL OR "amountEuros" > 0)
);

CREATE INDEX "MeasureBudgetEffect_status_idx" ON "MeasureBudgetEffect"("status");

ALTER TABLE "MeasureBudgetEffect"
    ADD CONSTRAINT "MeasureBudgetEffect_revisionId_fkey"
    FOREIGN KEY ("revisionId") REFERENCES "MeasureRevision"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

-- SEC-03: read and written by the application only. A suggestion nobody reviewed must not be
-- readable through the Data API.
ALTER TABLE "MeasureBudgetEffect" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE "MeasureBudgetEffect" FROM PUBLIC, anon, authenticated;

COMMIT;
