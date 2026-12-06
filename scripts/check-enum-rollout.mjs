import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// A deliberately conservative guard: even two separate migration files land before the app.
export function unsafeEnumRollouts(migrations) {
  const sqlFiles = migrations.map(({ path, sql }) => ({
    path,
    sql: sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " "),
  }));
  const additions = sqlFiles.flatMap(({ sql }) =>
    [
      ...sql.matchAll(
        /ALTER\s+TYPE\s+(?:"[^"]+"|[\w.]+)\s+ADD\s+VALUE\s+(?:IF\s+NOT\s+EXISTS\s+)?'((?:''|[^'])+)'/gi
      ),
    ].map((match) => match[1])
  );
  return sqlFiles.flatMap(({ path, sql }) => {
    const writes = sql
      .split(";")
      .filter((statement) => /\b(?:UPDATE|INSERT|MERGE)\b/i.test(statement));
    return additions
      .filter((value) => writes.some((statement) => statement.includes(`'${value}'`)))
      .map((value) => `${path}: data write uses newly added enum value '${value}'`);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const base = process.argv[2];
  if (!base) throw new Error("Usage: node scripts/check-enum-rollout.mjs <base-sha>");
  const paths = execFileSync(
    "git",
    ["diff", "--name-only", "--diff-filter=AM", `${base}...HEAD`, "--", "prisma/migrations"],
    { encoding: "utf8" }
  )
    .trim()
    .split("\n")
    .filter((path) => path.endsWith("/migration.sql"));
  const errors = unsafeEnumRollouts(
    paths.map((path) => ({ path, sql: readFileSync(path, "utf8") }))
  );
  if (errors.length) {
    console.error(errors.join("\n"));
    console.error(
      "Deploy the enum-compatible app first; move data in a later PR after production is READY."
    );
    process.exitCode = 1;
  }
}
