-- A declaration the HATVP no longer lists is kept, dated on the day a sync noticed it.
ALTER TABLE "Declaration" ADD COLUMN "unpublishedAt" TIMESTAMP(3);
