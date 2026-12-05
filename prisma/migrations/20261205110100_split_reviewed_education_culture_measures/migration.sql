BEGIN;

-- Keep editorial reviews and publication-pointer updates outside the cutover.
LOCK TABLE "Measure", "MeasureRevisionSubtopic", "MeasureSubtopic" IN SHARE ROW EXCLUSIVE MODE;

UPDATE "MeasureSubtopic"
SET "theme" = CASE WHEN "slug" IN ('ecole', 'enseignement-superieur-recherche')
                   THEN 'EDUCATION_RECHERCHE'::"ThemeCategory" ELSE 'CULTURE'::"ThemeCategory" END,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "theme" = 'EDUCATION_CULTURE'
  AND "slug" IN ('ecole', 'enseignement-superieur-recherche', 'culture-medias', 'jeunesse-sport', 'jeu-video');

-- Use the public revision whenever one exists. Unassigned measures and measures
-- with approved topics on both sides keep their historical theme for editorial review.
WITH decisions AS (
  SELECT m."id", min(st."theme"::text)::"ThemeCategory" AS target,
         array_agg(st."slug" ORDER BY st."slug") AS evidence
  FROM "Measure" m
  JOIN "Election" e ON e."id" = m."electionId"
  JOIN "MeasureRevisionSubtopic" a ON a."revisionId" = coalesce(m."publishedRevisionId", m."latestRevisionId")
  JOIN "MeasureSubtopic" st ON st."id" = a."subtopicId"
  WHERE e."slug" = 'presidentielle-2027' AND m."theme" = 'EDUCATION_CULTURE' AND a."status" = 'APPROVED'
  GROUP BY m."id"
  HAVING count(DISTINCT st."theme") = 1
     AND bool_and(st."active" AND st."theme" IN ('EDUCATION_RECHERCHE', 'CULTURE'))
), moved AS (
  UPDATE "Measure" m SET "theme" = d.target, "updatedAt" = CURRENT_TIMESTAMP
  FROM decisions d WHERE m."id" = d."id" AND m."theme" = 'EDUCATION_CULTURE'
  RETURNING m."id", m."theme", d.evidence
)
INSERT INTO "AuditLog" ("id", "action", "entityType", "entityId", "changes", "userId")
SELECT gen_random_uuid()::text, 'RECLASSIFY_MEASURE_THEME', 'Measure', "id",
       jsonb_build_object('previousTheme', 'EDUCATION_CULTURE', 'targetTheme', "theme",
                          'approvedSubtopics', evidence, 'taxonomyVersion', '2026-12-05-v6'),
       'migration:split-education-culture'
FROM moved;

COMMIT;
