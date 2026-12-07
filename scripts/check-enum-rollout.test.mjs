import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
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

for (const text of [
  "motif; détail",
  "motif -- détail",
  "motif /* détail */",
  "l''article; -- détail",
]) {
  test(`SQL string punctuation cannot hide a write: ${text}`, () => {
    assert.equal(
      unsafeEnumRollouts([
        migration(
          addition + `UPDATE "Measure" SET "depublicationReason" = '${text}', "theme" = 'CULTURE';`
        ),
      ]).length,
      1
    );
  });
}

test("quoted identifiers, escaped strings and nested comments preserve the statement", () => {
  assert.equal(
    unsafeEnumRollouts([
      migration(
        addition +
          String.raw`UPDATE "Measure;--" SET "reason" = E'l\'article; -- détail', "theme" = 'CULTURE';`
      ),
    ]).length,
    1
  );
  assert.equal(
    unsafeEnumRollouts([
      migration(
        addition + `UPDATE /* outer /* nested */ comment */ "Measure" SET theme = 'CULTURE';`
      ),
    ]).length,
    1
  );
  assert.equal(
    unsafeEnumRollouts([
      migration(
        `ALTER TYPE "public"."ThemeCategory" ADD VALUE 'L''ART'; UPDATE "Measure" SET theme = 'L''ART';`
      ),
    ]).length,
    1
  );
});

test("SQL-looking literal data and comments cannot invent an addition or write", () => {
  assert.deepEqual(
    unsafeEnumRollouts([
      migration(
        addition +
          `SELECT 'UPDATE', 'CULTURE'; SELECT "UPDATE", 'CULTURE'; -- UPDATE x SET theme = 'CULTURE';`
      ),
    ]),
    []
  );
  assert.deepEqual(
    unsafeEnumRollouts([
      migration(`SELECT $$${addition}$$; UPDATE "Measure" SET theme = 'CULTURE';`),
    ]),
    []
  );
  assert.deepEqual(
    unsafeEnumRollouts([
      migration(`SELECT $body$${addition}$body$; UPDATE "Measure" SET theme = 'CULTURE';`),
    ]),
    []
  );
  assert.deepEqual(
    unsafeEnumRollouts([migration(`/* ${addition} */ UPDATE "Measure" SET theme = 'CULTURE';`)]),
    []
  );
});

test("an incomplete SQL lexical construct fails closed", () => {
  for (const sql of [
    "/* unfinished",
    "SELECT 'unfinished",
    'SELECT "unfinished',
    "DO $body$unfinished",
  ]) {
    assert.throws(() => unsafeEnumRollouts([migration(sql)]), /Unterminated SQL/);
  }
});

for (const [expandPath, writePath] of [
  ["prisma/migrations/manual/expand.sql", "prisma/migrations/20261206/migration.sql"],
  ["prisma/migrations/20261206/migration.sql", "prisma/migrations/manual/move.sql"],
]) {
  test(`CLI checks all SQL migration layouts: ${expandPath} and ${writePath}`, () => {
    const cwd = mkdtempSync(join(tmpdir(), "enum-rollout-"));
    const git = (...args) =>
      execFileSync("git", args, {
        cwd,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      }).trim();
    const commit = () =>
      git(
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.com",
        "-c",
        "core.hooksPath=/dev/null",
        "commit",
        "-qm",
        "fixture"
      );
    try {
      git("init", "-q");
      git(
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.com",
        "-c",
        "core.hooksPath=/dev/null",
        "commit",
        "--allow-empty",
        "-qm",
        "base"
      );
      const base = git("rev-parse", "HEAD");
      for (const [path, sql] of [
        [expandPath, addition],
        [writePath, `UPDATE "Measure" SET reason = 'motif; -- détail', theme = 'CULTURE';`],
      ]) {
        mkdirSync(join(cwd, path, ".."), { recursive: true });
        writeFileSync(join(cwd, path), sql);
      }
      git("add", ".");
      commit();
      const run = () =>
        spawnSync(
          process.execPath,
          [fileURLToPath(new URL("./check-enum-rollout.mjs", import.meta.url)), base],
          { cwd, encoding: "utf8" }
        );
      const unsafe = run();
      assert.equal(unsafe.status, 1, unsafe.stderr);
      assert.match(unsafe.stderr, /data write uses newly added enum value 'CULTURE'/);
      writeFileSync(join(cwd, writePath), `UPDATE "Measure" SET theme = 'SANTE';`);
      git("add", ".");
      commit();
      const safe = run();
      assert.equal(safe.status, 0, safe.stderr);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
}
