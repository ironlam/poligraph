-- Titre du dossier porté par le scrutin de l'Assemblée nationale (objet.dossierLegislatif.libelle).
-- À appliquer en production avant le déploiement du code qui lit et écrit cette colonne, et avant
-- toute synchro lancée depuis ce code : le client Prisma généré la sélectionne par défaut.
-- Exécuter avec `npx prisma db execute --file prisma/migrations/manual/2026-12-19-scrutin-official-dossier-title.sql`
-- (DIRECT_URL est utilisé par prisma.config.ts). La migration Prisma horodatée reste utilisée
-- pour les bases neuves et locales.
--
-- La colonne se remplit ensuite par la synchro des scrutins de l'Assemblée, qui réécrit les
-- métadonnées officielles de chaque scrutin du fichier.

ALTER TABLE "Scrutin"
  ADD COLUMN IF NOT EXISTS "officialDossierTitle" TEXT;
