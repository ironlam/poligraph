-- Le trigger de "searchName" recalculait le nom à chaque écriture de la ligne : 83 µs par ligne,
-- soit 4 s de calcul à chaque recalcul de "prominenceScore", qui réécrit les 50 000 fiches.
-- Il ne recalcule plus que si le nom, le nom de famille, les alias ou "searchName" lui-même
-- changent. Le dernier cas garde la garantie : une écriture directe de "searchName" est
-- toujours écrasée par la valeur calculée.

BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.politician_search_name_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW."fullName" IS NOT DISTINCT FROM OLD."fullName"
     AND NEW."lastName" IS NOT DISTINCT FROM OLD."lastName"
     AND NEW."aliases" IS NOT DISTINCT FROM OLD."aliases"
     AND NEW."searchName" IS NOT DISTINCT FROM OLD."searchName" THEN
    RETURN NEW;
  END IF;
  NEW."searchName" := public.politician_search_name(NEW."fullName", NEW."lastName", NEW."aliases");
  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.politician_search_name_update() FROM PUBLIC;

COMMIT;
