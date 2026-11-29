-- Moteur de recherche commun : index trigrammes sur les titres et noms normalisés.
--
-- Les recherches de scrutins, dossiers, fact-checks et communes comparaient
-- unaccent(col) ILIKE '%q%'. unaccent() est STABLE, donc aucun index ne sert : balayage
-- complet à chaque frappe (mesuré le 2026-11-29 en prod : 105 ms sur Scrutin, 125 ms sur
-- Commune). Le moteur commun (src/lib/search/engine.ts) compare désormais
-- public.search_name_normalize(col), fonction IMMUTABLE posée par la migration
-- 20261129090000_politician_search_name. Ces index portent sur l'expression exacte qu'il
-- emploie ; la modifier d'un côté impose de la modifier de l'autre.
--
-- Index d'expression : pas de colonne ajoutée, pas de trigger, aucune réécriture de table.
-- Taille estimée : 10 Mo au total (Scrutin ~7 Mo, les trois autres ~3 Mo).
-- Écritures bloquées le temps de la construction, une à deux secondes par table.
--
-- Prérequis : pg_trgm et la fonction public.search_name_normalize.

BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE INDEX IF NOT EXISTS "Scrutin_title_search_trgm_idx"
ON "Scrutin" USING gin (public.search_name_normalize("title") gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "LegislativeDossier_title_search_trgm_idx"
ON "LegislativeDossier" USING gin (
  public.search_name_normalize("title" || ' ' || COALESCE("shortTitle", '')) gin_trgm_ops
);

CREATE INDEX IF NOT EXISTS "FactCheck_title_search_trgm_idx"
ON "FactCheck" USING gin (public.search_name_normalize("title") gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "Commune_name_search_trgm_idx"
ON "Commune" USING gin (public.search_name_normalize("name") gin_trgm_ops);

COMMIT;

-- idx_commune_name_trgm (sur le nom brut) n'est plus lu par la recherche de communes.
-- Il reste en place tant que la recherche des municipales (lib/data/commune-search.ts) n'est
-- pas passée au moteur commun ; le supprimer libérera environ 2 Mo.
