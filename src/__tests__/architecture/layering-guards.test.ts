/**
 * L-01 layering contract
 *
 * AGENTS.md §5 states the doctrine: "Pages import and render. Data modules query and cache.
 * Business logic sits in services." That sentence left one box unnamed, and the code filled it
 * in three different ways across sessions: `src/lib/data/`, `src/lib/<domain>/` and
 * `src/services/<domain>/` all became plausible homes for the same code. These guards name the
 * boxes and make the boundaries falsifiable.
 *
 * The two other boundaries of the contract are ESLint rules (`eslint.config.mjs`), where a ban on a
 * syntax belongs: `guards/read-layer-writes` (`src/lib/data/` never mutates) and
 * `guards/lib-network` (inside `src/lib/`, only `src/lib/api/` calls `fetch()`).
 *
 * Page data access
 * - Guarantee: no *new* public page reaches for the Prisma client. Pages render; `src/lib/data/`
 *   queries. This is the rule AGENTS.md §5 already states, made enforceable.
 * - Canonical syntax: `import { getX } from "@/lib/data/<domain>"`.
 * - Forbidden: `import { db } from "@/lib/db"` in a non-admin `page.tsx`.
 * - Limit: a ratchet, not a clean sheet. PAGE_DB_DEBT lists the pages that already do this. Entries
 *   may be removed as pages migrate; adding one fails review. Admin pages are out of scope: they
 *   are internal tooling with no caching contract.
 */

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const ROOT = process.cwd();
const SRC = path.join(ROOT, "src");

/**
 * Public pages that import the Prisma client directly, recorded on 2026-08-30.
 * Ratchet: shrink this list as pages move to `src/lib/data/`, never grow it.
 */
const PAGE_DB_DEBT = new Set([
  "src/app/affaires/[slug]/page.tsx",
  "src/app/affaires/condamnations/page.tsx",
  "src/app/affaires/parti/[slug]/page.tsx",
  "src/app/comparer/votes/page.tsx",
  "src/app/territoires/departements/page.tsx",
  "src/app/elections/[slug]/page.tsx",
  "src/app/elections/municipales-2026/communes/[inseeCode]/page.tsx",
  "src/app/elections/municipales-2026/page.tsx",
  "src/app/factchecks/[slug]/page.tsx",
  "src/app/parlement/dossiers/[slug]/page.tsx",
  "src/app/parlement/dossiers/page.tsx",
  "src/app/parlement/votes/[slug]/page.tsx",
  "src/app/parlement/votes/themes/[theme]/page.tsx",
  "src/app/parlement/votes/themes/page.tsx",
  "src/app/partis/[slug]/page.tsx",
  "src/app/politiques/[slug]/page.tsx",
  "src/app/politiques/[slug]/relations/page.tsx",
  "src/app/politiques/[slug]/votes/page.tsx",
  "src/app/politiques/page.tsx",
]);

interface SourceUnit {
  /** Repository-relative path with forward slashes. */
  file: string;
  source: ts.SourceFile;
}

interface Violation {
  file: string;
  line: number;
  message: string;
}

function isExcluded(relative: string): boolean {
  return (
    relative.startsWith("src/generated/") ||
    relative.includes("/__tests__/") ||
    relative.includes("/__e2e__/") ||
    /\.(test|spec|stories)\.tsx?$/.test(relative)
  );
}

function collectUnits(): SourceUnit[] {
  const units: SourceUnit[] = [];

  const walk = (directory: string): void => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(absolute);
        continue;
      }
      if (!/\.tsx?$/.test(entry.name)) continue;

      const relative = path.relative(ROOT, absolute).split(path.sep).join("/");
      if (isExcluded(relative)) continue;

      units.push({
        file: relative,
        source: ts.createSourceFile(
          relative,
          fs.readFileSync(absolute, "utf8"),
          ts.ScriptTarget.Latest,
          true,
          relative.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
        ),
      });
    }
  };

  walk(SRC);
  return units;
}

const UNITS = collectUnits();

function walkNodes(node: ts.Node, visit: (node: ts.Node) => void): void {
  visit(node);
  node.forEachChild((child) => walkNodes(child, visit));
}

function lineOf(unit: SourceUnit, node: ts.Node): number {
  return unit.source.getLineAndCharacterOfPosition(node.getStart(unit.source)).line + 1;
}

function format(violations: Violation[]): string {
  return violations.map((v) => `  ${v.file}:${v.line} — ${v.message}`).join("\n");
}

function importsPrismaClient(unit: SourceUnit): ts.Node | null {
  let found: ts.Node | null = null;

  walkNodes(unit.source, (node) => {
    if (found) return;

    const specifier = ts.isImportDeclaration(node)
      ? node.moduleSpecifier
      : ts.isCallExpression(node) &&
          node.expression.kind === ts.SyntaxKind.ImportKeyword &&
          node.arguments.length > 0
        ? node.arguments[0]
        : undefined;

    if (specifier && ts.isStringLiteral(specifier) && specifier.text === "@/lib/db") {
      found = node;
    }
  });

  return found;
}

describe("L-01 layering contract", () => {
  it("scans a meaningful number of source files", () => {
    // Guards that silently scan nothing pass forever. Anchor the sample size.
    expect(UNITS.length).toBeGreaterThan(900);
  });

  describe("page data access", () => {
    const publicPages = UNITS.filter(
      (u) => u.file.endsWith("/page.tsx") && !u.file.startsWith("src/app/admin/")
    );

    it("admits no new public page that imports the Prisma client", () => {
      const offenders = publicPages
        .filter((u) => !PAGE_DB_DEBT.has(u.file))
        .map((u) => ({ unit: u, node: importsPrismaClient(u) }))
        .filter((entry): entry is { unit: SourceUnit; node: ts.Node } => entry.node !== null)
        .map(({ unit, node }) => ({
          file: unit.file,
          line: lineOf(unit, node),
          message: 'imports "@/lib/db" — pages render, src/lib/data/ queries',
        }));

      expect(offenders, `New pages must read through src/lib/data/.\n${format(offenders)}`).toEqual(
        []
      );
    });

    it("shrinks the debt list as pages migrate", () => {
      // A page that stopped importing db must leave PAGE_DB_DEBT, so the ratchet keeps tightening.
      const settled = [...PAGE_DB_DEBT].filter((file) => {
        const unit = publicPages.find((u) => u.file === file);
        return unit !== undefined && importsPrismaClient(unit) === null;
      });

      expect(
        settled,
        `These pages no longer import the Prisma client. Remove them from PAGE_DB_DEBT:\n${settled.join("\n")}`
      ).toEqual([]);

      const vanished = [...PAGE_DB_DEBT].filter(
        (file) => !publicPages.some((u) => u.file === file)
      );
      expect(vanished, "PAGE_DB_DEBT names pages that no longer exist").toEqual([]);
    });
  });
});
