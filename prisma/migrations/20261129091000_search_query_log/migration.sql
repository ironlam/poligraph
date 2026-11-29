-- Journal des recherches internes. Aucune donnée d'identification : ni IP, ni session.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TYPE "SearchLogSurface" AS ENUM ('PALETTE', 'PAGE');

CREATE TABLE "SearchQueryLog" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "surface" "SearchLogSurface" NOT NULL,
    "query" TEXT NOT NULL,
    "resultCount" INTEGER NOT NULL,
    "clickedCategory" TEXT,
    "clickedPosition" INTEGER,
    CONSTRAINT "SearchQueryLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SearchQueryLog_createdAt_idx" ON "SearchQueryLog"("createdAt");

-- SEC-03: written by the application only, never readable through the Data API.
ALTER TABLE "SearchQueryLog" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE "SearchQueryLog" FROM PUBLIC, anon, authenticated;

COMMIT;
