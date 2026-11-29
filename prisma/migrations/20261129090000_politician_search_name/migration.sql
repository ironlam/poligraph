-- Recherche de personnes : une colonne normalisée et indexée par trigrammes.
--
-- unaccent() est STABLE, donc refusée dans un index. Les requêtes appliquaient
-- unaccent(col) ILIKE '%q%' sur 50 000 fiches à chaque frappe, en balayage
-- séquentiel (250 ms en moyenne). La normalisation est faite une fois, à
-- l'écriture, par un trigger ; la lecture compare une colonne simple que l'index
-- GIN trigramme sert pour LIKE comme pour la similarité stricte (<<%).
--
-- Additive : aucune requête existante ne dépend de cette colonne. L'appliquer
-- avant de déployer le code qui la lit.

BEGIN;
SET LOCAL lock_timeout = '5s';

-- Forme à deux arguments avec dictionnaire explicite : elle ne dépend pas du
-- search_path, ce qui rend la déclaration IMMUTABLE honnête.
CREATE OR REPLACE FUNCTION public.search_name_normalize(input text)
RETURNS text
LANGUAGE sql
IMMUTABLE
STRICT
PARALLEL SAFE
AS $$
  SELECT btrim(
    regexp_replace(
      lower(public.unaccent('public.unaccent'::regdictionary, input)),
      '[^a-z0-9]+',
      ' ',
      'g'
    )
  )
$$;

-- Le trigger couvre toute écriture, pas seulement celles qui touchent le nom :
-- une mise à jour qui recopie un ancien "searchName" dans ses données ne peut
-- pas laisser la colonne en désaccord avec le nom.

-- Nom complet, puis le nom compacté quand il contient un espace ou un tiret
-- (« le pen » donne aussi « lepen »), puis les alias (nom de naissance, nom
-- d'usage). Une requête tapée sous l'une de ces formes retrouve la fiche.
CREATE OR REPLACE FUNCTION public.politician_search_name(
  full_name text,
  last_name text,
  name_aliases text[]
)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT btrim(concat_ws(
    ' ',
    public.search_name_normalize(full_name),
    CASE
      WHEN public.search_name_normalize(last_name) LIKE '% %'
        THEN replace(public.search_name_normalize(last_name), ' ', '')
    END,
    public.search_name_normalize(array_to_string(name_aliases, ' '))
  ))
$$;

CREATE OR REPLACE FUNCTION public.politician_search_name_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW."searchName" := public.politician_search_name(NEW."fullName", NEW."lastName", NEW."aliases");
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.search_name_normalize(text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.politician_search_name(text, text, text[]) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.politician_search_name_update() FROM PUBLIC;

ALTER TABLE "Politician" ADD COLUMN IF NOT EXISTS "searchName" TEXT;

DROP TRIGGER IF EXISTS politician_search_name_trigger ON "Politician";
CREATE TRIGGER politician_search_name_trigger
BEFORE INSERT OR UPDATE
ON "Politician"
FOR EACH ROW
EXECUTE FUNCTION public.politician_search_name_update();

UPDATE "Politician"
SET "searchName" = public.politician_search_name("fullName", "lastName", "aliases");

CREATE INDEX IF NOT EXISTS "Politician_searchName_trgm_idx"
ON "Politician" USING gin ("searchName" gin_trgm_ops);

COMMIT;
