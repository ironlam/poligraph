-- Les réponses au quiz ne sont plus conservées avec l'adresse email de l'abonné.
-- À appliquer en production APRÈS le déploiement du code qui ne connaît plus cette colonne :
-- le code déjà en ligne la lit dans les requêtes Prisma sans `select` sur "Subscriber".
--   npx prisma db execute --file prisma/migrations/20261229230000_drop_subscriber_quiz_profile/migration.sql
--   npx prisma migrate resolve --applied 20261229230000_drop_subscriber_quiz_profile
ALTER TABLE "Subscriber" DROP COLUMN IF EXISTS "boussoleProfile";
