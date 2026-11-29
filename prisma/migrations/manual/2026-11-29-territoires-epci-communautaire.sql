-- Territoires, lot D, deuxième partie : comptes des intercommunalités (OFGL, groupements à
-- fiscalité propre) et conseillers communautaires (répertoire national des élus).
--
-- Ajouts seuls : la valeur EPCI de "RepereTerritoryType" (comptes rangés sous le SIREN de
-- l'intercommunalité) et la valeur COMMUNAUTAIRE de "ConseilNiveau". Aucune ligne existante
-- n'est modifiée. Une valeur d'énumération ne se retire pas.
-- Rejouable : chaque instruction porte IF NOT EXISTS.
-- Appliquée en production le 29 novembre 2026, avant le code qui écrit ces valeurs :
--   npx prisma db execute --file prisma/migrations/manual/2026-11-29-territoires-epci-communautaire.sql
-- (utilise DIRECT_URL).

ALTER TYPE "RepereTerritoryType" ADD VALUE IF NOT EXISTS 'EPCI';

ALTER TYPE "ConseilNiveau" ADD VALUE IF NOT EXISTS 'COMMUNAUTAIRE';
