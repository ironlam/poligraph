-- Fil du territoire (Territoires v2, lot E, D30) : rendez-vous publics des candidats.
--
-- Un rendez-vous annoncé par un candidat est un événement de la commune où il a lieu, rattaché à
-- sa candidature : la fiche du candidat lit ses rendez-vous par cette colonne. Elle est vide pour
-- tous les autres types d'événement.
--
-- Aucune ligne existante n'est modifiée : la colonne est facultative et sans valeur par défaut.
-- La suppression d'une candidature emporte ses rendez-vous, pour ne pas laisser un événement qui
-- nomme une personne sans rattachement. La politique RLS (lecture `anon` des seules lignes
-- PUBLISHED) est inchangée.
--
-- NON APPLIQUÉE. À relire avant application, avec une sauvegarde pg_dump :
--   npx prisma db execute --file prisma/migrations/manual/2026-12-02-territoire-evenement-candidature.sql
-- (utilise DIRECT_URL). À appliquer AVANT la fusion du code qui déclare la colonne : la synchro
-- quotidienne tourne depuis `main` contre la production, et Prisma lit toutes les colonnes
-- déclarées dès qu'une requête ne nomme pas les siennes.

ALTER TABLE "TerritoireEvenement" ADD COLUMN "candidacyId" TEXT;

ALTER TABLE "TerritoireEvenement"
  ADD CONSTRAINT "TerritoireEvenement_candidacyId_fkey"
  FOREIGN KEY ("candidacyId") REFERENCES "Candidacy"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "TerritoireEvenement_candidacyId_status_occurredOn_idx"
  ON "TerritoireEvenement" ("candidacyId", "status", "occurredOn");
