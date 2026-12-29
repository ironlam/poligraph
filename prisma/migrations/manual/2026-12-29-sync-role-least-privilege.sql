-- Rôle de base de données dédié aux synchronisations (GitHub Actions, scripts lancés hors Vercel).
--
-- Il lit et écrit les données éditoriales, sans aucun droit sur les données personnelles des
-- lecteurs (abonnés, retours visiteurs, comptes d'administration) et sans droit de modifier le
-- schéma. L'application sur Vercel garde sa propre connexion.
--
-- Idempotent : peut être rejoué après l'ajout de nouvelles tables.
--   npx prisma db execute --file prisma/migrations/manual/2026-12-29-sync-role-least-privilege.sql
--
-- Le rôle est créé sans connexion. Pour l'activer, dans l'éditeur SQL de Supabase :
--   ALTER ROLE poligraph_sync WITH LOGIN PASSWORD '<mot de passe généré, 32 caractères au moins>';
-- puis remplacer le secret DATABASE_URL des GitHub Actions par l'URL du pooler avec l'utilisateur
-- `poligraph_sync.<référence du projet>`.

DO $role$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'poligraph_sync') THEN
    -- BYPASSRLS : toutes les tables ont la sécurité par ligne activée sans politique ; c'est la
    -- liste des droits ci-dessous, pas RLS, qui borne ce rôle.
    CREATE ROLE poligraph_sync NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT BYPASSRLS;
  END IF;
END
$role$;

-- USAGE sur le schéma public vient déjà de PUBLIC ; CREATE n'y est accordé à personne d'autre que
-- son propriétaire, donc ce rôle ne peut ni créer ni modifier de table.

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO poligraph_sync;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO poligraph_sync;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO poligraph_sync;

-- Tables créées plus tard par les migrations (rôle propriétaire `postgres`).
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO poligraph_sync;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO poligraph_sync;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO poligraph_sync;

-- Données personnelles des lecteurs : aucun accès. Seules l'application et l'administration
-- (connexion de Vercel) les traitent.
DO $personal$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['Subscriber', 'VisitorFeedback', 'AdminUser']
  LOOP
    IF to_regclass(format('public.%I', table_name)) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM poligraph_sync', table_name);
    END IF;
  END LOOP;
END
$personal$;

-- Journal des modifications : les synchronisations y ajoutent et y lisent des traces, mais n'en
-- modifient ni n'en suppriment aucune.
REVOKE UPDATE, DELETE ON TABLE public."AuditLog" FROM poligraph_sync;
