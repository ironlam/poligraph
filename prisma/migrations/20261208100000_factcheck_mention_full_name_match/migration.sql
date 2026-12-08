-- How a fact-check mention was matched, stored instead of read from a space in the name: a last
-- name with a particle ("Le Maire", "De France") holds a space and was counted as a full name.
ALTER TABLE "FactCheckMention" ADD COLUMN "fullNameMatch" BOOLEAN NOT NULL DEFAULT false;

-- Existing rows: a name with a space that is not the politician's last name was matched on a full
-- name (the sync and the admin write `fullName`; a few older rows hold it without accents). A last
-- name alone stays false and waits for review, compound or not.
UPDATE "FactCheckMention" m
SET "fullNameMatch" = true
FROM "Politician" p
WHERE p.id = m."politicianId"
  AND strpos(btrim(m."matchedName"), ' ') > 0
  AND btrim(m."matchedName") <> btrim(p."lastName");
