BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE "AffairReply" (
    "id" TEXT NOT NULL,
    "affairId" TEXT NOT NULL,
    "author" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "AffairReply_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AffairReply_affairId_fkey" FOREIGN KEY ("affairId") REFERENCES "Affair"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "AffairReply_affairId_publishedAt_idx" ON "AffairReply"("affairId", "publishedAt");

ALTER TABLE "AffairReply" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE "AffairReply" FROM PUBLIC, anon, authenticated;

COMMIT;
