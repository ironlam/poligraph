import { test } from "node:test";
import assert from "node:assert/strict";
import { unsafeEnumRollouts } from "./check-enum-rollout.mjs";
const migration = (sql, path = "migration.sql") => ({ path, sql });
const addition = `ALTER TYPE "ThemeCategory" ADD VALUE IF NOT EXISTS 'CULTURE';`;
test("expand only is allowed", () =>
  assert.deepEqual(unsafeEnumRollouts([migration(addition)]), []));
test("data move after an earlier deployment is allowed", () =>
  assert.deepEqual(unsafeEnumRollouts([migration(`UPDATE "Measure" SET theme = 'CULTURE';`)]), []));
test("same-file and cross-file writes fail", () => {
  assert.equal(
    unsafeEnumRollouts([migration(addition + `UPDATE "Measure" SET theme = 'CULTURE';`)]).length,
    1
  );
  assert.equal(
    unsafeEnumRollouts([
      migration(addition, "expand.sql"),
      migration(`UPDATE "Measure" SET theme = 'CULTURE';`, "move.sql"),
    ]).length,
    1
  );
});
test("comments cannot hide a write or invent an enum addition", () => {
  assert.equal(
    unsafeEnumRollouts([
      migration(addition + `UPDATE /* comment */ "Measure" SET theme = 'CULTURE';`),
    ]).length,
    1
  );
  assert.deepEqual(
    unsafeEnumRollouts([migration(`-- ${addition}\nUPDATE "Measure" SET theme = 'CULTURE';`)]),
    []
  );
});
test("insert into the new enum is rejected; unrelated updates are allowed", () => {
  assert.equal(
    unsafeEnumRollouts([migration(addition + `INSERT INTO "Measure" (theme) VALUES ('CULTURE');`)])
      .length,
    1
  );
  assert.deepEqual(
    unsafeEnumRollouts([migration(addition + `UPDATE "Measure" SET theme = 'SANTE';`)]),
    []
  );
});
