BEGIN;

-- Keep editorial reviews and publication-pointer updates outside the cutover.
LOCK TABLE "Measure", "MeasureRevision", "MeasureRevisionSubtopic", "MeasureSubtopic" IN SHARE ROW EXCLUSIVE MODE;

UPDATE "MeasureSubtopic"
SET "theme" = CASE WHEN "slug" IN ('ecole', 'enseignement-superieur-recherche')
                     THEN 'EDUCATION_RECHERCHE'::"ThemeCategory"
                   WHEN "slug" = 'jeunesse-sport' THEN 'SPORT_JEUNESSE'::"ThemeCategory"
                   ELSE 'CULTURE'::"ThemeCategory" END,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "theme" = 'EDUCATION_CULTURE'
  AND "slug" IN ('ecole', 'enseignement-superieur-recherche', 'culture-medias', 'jeunesse-sport', 'jeu-video');

-- A measure moves only when the approved subtopics of its reference revision all name the same
-- new theme. The reference is what the public reads: the published revision of a published
-- measure, the latest revision otherwise (a depublished measure keeps its publishedRevisionId).
-- Unassigned measures and measures approved on both sides keep the historical theme: the
-- classifier batch (npm run measures:reclassify-historical-theme) or a human in the admin
-- decides for them.
CREATE TEMP TABLE "_theme_split_moves" ON COMMIT DROP AS
SELECT m."id",
       min(st."theme"::text)::"ThemeCategory" AS "target",
       array_agg(st."slug" ORDER BY st."slug") AS "evidence"
FROM "Measure" m
JOIN "Election" e ON e."id" = m."electionId"
JOIN "MeasureRevisionSubtopic" a
  ON a."revisionId" = CASE WHEN m."publicationStatus" = 'PUBLISHED' THEN m."publishedRevisionId"
                           ELSE m."latestRevisionId" END
JOIN "MeasureSubtopic" st ON st."id" = a."subtopicId"
WHERE e."slug" = 'presidentielle-2027' AND m."theme" = 'EDUCATION_CULTURE' AND a."status" = 'APPROVED'
GROUP BY m."id"
HAVING count(DISTINCT st."theme") = 1
   AND bool_and(st."active" AND st."theme" IN ('EDUCATION_RECHERCHE', 'CULTURE', 'SPORT_JEUNESSE'));

-- Same rule as reclassifyMeasureTheme(): no revision of a moved measure keeps an assignment,
-- approved, suggested or refused, to a subtopic of another theme. Their former state goes to
-- the audit log below.
CREATE TEMP TABLE "_theme_split_removed" ON COMMIT DROP AS
SELECT mv."id" AS "measureId", a."revisionId", a."subtopicId", st."slug",
       st."theme"::text AS "theme", a."status"::text AS "status"
FROM "_theme_split_moves" mv
JOIN "MeasureRevision" r ON r."measureId" = mv."id"
JOIN "MeasureRevisionSubtopic" a ON a."revisionId" = r."id"
JOIN "MeasureSubtopic" st ON st."id" = a."subtopicId"
WHERE st."theme" <> mv."target";

DELETE FROM "MeasureRevisionSubtopic" a
USING "_theme_split_removed" x
WHERE a."revisionId" = x."revisionId" AND a."subtopicId" = x."subtopicId";

UPDATE "Measure" m
SET "theme" = mv."target", "updatedAt" = CURRENT_TIMESTAMP
FROM "_theme_split_moves" mv
WHERE m."id" = mv."id";

INSERT INTO "AuditLog" ("id", "action", "entityType", "entityId", "changes", "userId")
SELECT gen_random_uuid()::text, 'RECLASSIFY_MEASURE_THEME', 'Measure', mv."id",
       jsonb_build_object(
         'previousTheme', 'EDUCATION_CULTURE',
         'targetTheme', mv."target",
         'approvedSubtopics', mv."evidence",
         'removedSubtopicAssignments', coalesce(
           (SELECT jsonb_agg(jsonb_build_object(
                     'revisionId', x."revisionId", 'subtopicId', x."subtopicId",
                     'slug', x."slug", 'theme', x."theme", 'status', x."status"))
            FROM "_theme_split_removed" x WHERE x."measureId" = mv."id"),
           '[]'::jsonb),
         'taxonomyVersion', '2026-12-05-v6'),
       'migration:split-education-culture'
FROM "_theme_split_moves" mv;

COMMIT;
