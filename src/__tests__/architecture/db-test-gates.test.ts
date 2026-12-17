import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * A test that touches the database is gated on WHICH database `DATABASE_URL` names, never on
 * whether it is set (#547, #1647). `.env` points at production, so a gate on presence runs the
 * suite against production as soon as someone exports `DATABASE_URL` in their shell. The gates
 * are `describeIfLocalDb` and `describeIfDisposableDb` from `@/test/db-guard`.
 *
 * CI cannot catch a wrong gate by running the suites: its unit job has no `DATABASE_URL`, so
 * both kinds skip there. Hence a static rule, read from the syntax tree so a gate quoted in a
 * comment does not count.
 */

const ROOTS = ["src", "scripts"];
const TEST_FILE = /\.(test|spec)\.tsx?$/;
const TEST_FUNCTIONS = new Set(["describe", "it", "test"]);

function testFiles(directory: string): string[] {
  return readdirSync(join(process.cwd(), directory), { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : testFiles(path);
    return TEST_FILE.test(entry.name) ? [relative(process.cwd(), join(process.cwd(), path))] : [];
  });
}

function rootIdentifier(expression: ts.Expression): string | null {
  let current = expression;
  while (ts.isPropertyAccessExpression(current)) current = current.expression;
  return ts.isIdentifier(current) ? current.text : null;
}

function readsDatabaseUrl(node: ts.Node): boolean {
  let found = false;
  const visit = (child: ts.Node) => {
    if (
      (ts.isPropertyAccessExpression(child) && child.name.text === "DATABASE_URL") ||
      (ts.isElementAccessExpression(child) &&
        ts.isStringLiteral(child.argumentExpression) &&
        child.argumentExpression.text === "DATABASE_URL")
    ) {
      found = true;
    }
    if (!found) ts.forEachChild(child, visit);
  };
  visit(node);
  return found;
}

/** The gates in `source` that pick a test function from `DATABASE_URL` alone. */
function presenceGates(fileName: string, source: string): string[] {
  const file = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  const gates: string[] = [];
  const visit = (node: ts.Node) => {
    // process.env.DATABASE_URL ? describe : describe.skip
    if (
      ts.isConditionalExpression(node) &&
      readsDatabaseUrl(node.condition) &&
      [node.whenTrue, node.whenFalse].some((branch) =>
        TEST_FUNCTIONS.has(rootIdentifier(branch) ?? "")
      )
    ) {
      gates.push(node.getText());
    }
    // describe.skipIf(!process.env.DATABASE_URL), it.runIf(process.env.DATABASE_URL)
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ["skipIf", "runIf"].includes(node.expression.name.text) &&
      TEST_FUNCTIONS.has(rootIdentifier(node.expression.expression) ?? "") &&
      node.arguments.some(readsDatabaseUrl)
    ) {
      gates.push(node.getText());
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return gates;
}

describe("database tests are gated on which database, not on its presence", () => {
  it("recognises the presence gates and leaves the db-guard gates alone", () => {
    const flagged = [
      "const d = process.env.DATABASE_URL ? describe : describe.skip;",
      "const d = !process.env.DATABASE_URL ? describe.skip : describe;",
      'const d = process.env["DATABASE_URL"] ? it : it.skip;',
      "describe.skipIf(!process.env.DATABASE_URL)('suite', () => {});",
      "it.runIf(process.env.DATABASE_URL)('case', () => {});",
    ];
    for (const source of flagged)
      expect(presenceGates("sample.ts", source), source).toHaveLength(1);

    const allowed = [
      'import { describeIfLocalDb } from "@/test/db-guard";',
      "const d = isLocalTestDb() ? describe : describe.skip;",
      "// const d = process.env.DATABASE_URL ? describe : describe.skip;",
      "const url = process.env.DATABASE_URL ? 'set' : 'unset';",
    ];
    for (const source of allowed) expect(presenceGates("sample.ts", source), source).toEqual([]);
  });

  const files = ROOTS.flatMap(testFiles);

  it("finds the test files", () => {
    expect(files).toContain("src/services/sync/__tests__/amendments-an/writer.test.ts");
  });

  it("no test file gates on the presence of DATABASE_URL", () => {
    const offenders = files.flatMap((path) =>
      presenceGates(path, readFileSync(join(process.cwd(), path), "utf8")).map(
        (gate) => `${path}: ${gate}`
      )
    );
    expect(offenders).toEqual([]);
  });
});
