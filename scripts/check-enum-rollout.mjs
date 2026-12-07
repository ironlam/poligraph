import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Keep SQL literals intact: punctuation and comment markers inside them are data.
function sqlStatements(sql) {
  const statements = [[]];
  let i = 0;
  const push = (kind, value) => statements.at(-1).push({ kind, value });
  while (i < sql.length) {
    if (/\s/.test(sql[i])) {
      i++;
      continue;
    }
    if (sql.startsWith("--", i)) {
      const end = sql.indexOf("\n", i + 2);
      i = end < 0 ? sql.length : end + 1;
      continue;
    }
    if (sql.startsWith("/*", i)) {
      let depth = 1;
      i += 2;
      while (i < sql.length && depth) {
        if (sql.startsWith("/*", i)) {
          depth++;
          i += 2;
        } else if (sql.startsWith("*/", i)) {
          depth--;
          i += 2;
        } else i++;
      }
      if (depth) throw new Error("Unterminated SQL comment");
      continue;
    }
    const escaped = /[eE]/.test(sql[i]) && sql[i + 1] === "'";
    if (sql[i] === "'" || sql[i] === '"' || escaped) {
      if (escaped) i++;
      const quote = sql[i++];
      let value = "";
      let closed = false;
      while (i < sql.length) {
        if (escaped && sql[i] === "\\") {
          value += sql[i + 1] ?? "";
          i += 2;
        } else if (sql[i] === quote) {
          if (sql[i + 1] === quote) {
            value += quote;
            i += 2;
          } else {
            i++;
            closed = true;
            break;
          }
        } else value += sql[i++];
      }
      if (!closed) throw new Error("Unterminated SQL quoted value");
      push(quote === "'" ? "string" : "identifier", value);
      continue;
    }
    const dollar = sql.slice(i).match(/^\$(?:[a-zA-Z_][a-zA-Z_0-9]*)?\$/)?.[0];
    if (dollar) {
      const end = sql.indexOf(dollar, i + dollar.length);
      if (end < 0) throw new Error("Unterminated SQL dollar quote");
      // Function bodies and dynamic SQL are outside this literal-write guard.
      push("opaque", "");
      i = end + dollar.length;
      continue;
    }
    if (sql[i] === ";") {
      statements.push([]);
      i++;
      continue;
    }
    const word = sql.slice(i).match(/^[a-zA-Z_][a-zA-Z_0-9$]*/)?.[0];
    if (word) {
      push("word", word.toUpperCase());
      i += word.length;
    } else push("symbol", sql[i++]);
  }
  return statements;
}

const keyword = (token, value) => token?.kind === "word" && token.value === value;

// A deliberately conservative guard: even two separate migration files land before the app.
export function unsafeEnumRollouts(migrations) {
  const files = migrations.map(({ path, sql }) => ({ path, statements: sqlStatements(sql) }));
  const additions = new Set();
  for (const { statements } of files) {
    for (const tokens of statements) {
      if (!keyword(tokens[0], "ALTER") || !keyword(tokens[1], "TYPE")) continue;
      const add = tokens.findIndex(
        (token, i) => keyword(token, "ADD") && keyword(tokens[i + 1], "VALUE")
      );
      if (add < 0) continue;
      let valueIndex = add + 2;
      if (
        keyword(tokens[valueIndex], "IF") &&
        keyword(tokens[valueIndex + 1], "NOT") &&
        keyword(tokens[valueIndex + 2], "EXISTS")
      )
        valueIndex += 3;
      if (tokens[valueIndex]?.kind === "string") additions.add(tokens[valueIndex].value);
    }
  }
  return files.flatMap(({ path, statements }) => {
    const writes = statements.filter((tokens) =>
      tokens.some((token) => ["UPDATE", "INSERT", "MERGE"].some((verb) => keyword(token, verb)))
    );
    return [...additions]
      .filter((value) =>
        writes.some((tokens) =>
          tokens.some((token) => token.kind === "string" && token.value === value)
        )
      )
      .map((value) => `${path}: data write uses newly added enum value '${value}'`);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const base = process.argv[2];
  if (!base) throw new Error("Usage: node scripts/check-enum-rollout.mjs <base-sha>");
  const paths = execFileSync(
    "git",
    [
      "diff",
      "--name-only",
      "-z",
      "--no-renames",
      "--diff-filter=AM",
      `${base}...HEAD`,
      "--",
      "prisma/migrations",
    ],
    { encoding: "utf8" }
  )
    .split("\0")
    .filter((path) => path.endsWith(".sql"));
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
