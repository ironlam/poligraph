-- Preserve the dossier title carried by the official AN scrutin payload
-- (objet.dossierLegislatif.libelle). For a 49-3 censure motion it names the engagement of the
-- Government's responsibility, reading included, before the dossier file publishes it.
ALTER TABLE "Scrutin" ADD COLUMN "officialDossierTitle" TEXT;
