/**
 * L-01 layering contract
 *
 * AGENTS.md §5 states the doctrine: "Pages import and render. Data modules query and cache.
 * Business logic sits in services." That sentence left one box unnamed, and the code filled it
 * in three different ways across sessions: `src/lib/data/`, `src/lib/<domain>/` and
 * `src/services/<domain>/` all became plausible homes for the same code. These guards name the
 * boxes and make the boundaries falsifiable.
 *
 * Two boundaries of the contract are ESLint rules (`eslint.config.mjs`), where a ban on a syntax
 * belongs: `guards/read-layer-writes` (`src/lib/data/` never mutates) and `guards/lib-network`
 * (inside `src/lib/`, only `src/lib/api/` calls `fetch()`).
 *
 * The third, "no public page imports the Prisma client", is the dependency-cruiser rule
 * `public-page-not-to-db` (`.dependency-cruiser.cjs`). It reads its exceptions from
 * `page-db-debt.json`, the pages that predate the rule. dependency-cruiser cannot tell that an
 * exception is no longer needed, so this file keeps that one check: a page that stopped importing
 * `@/lib/db`, or that no longer exists, must leave the list. A ratchet: the list shrinks as pages
 * move to `src/lib/data/`, it never grows.
 */

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import pageDbDebt from "./page-db-debt.json";

const ROOT = process.cwd();
const SRC = path.join(ROOT, "src");

/**
 * Public pages that import the Prisma client directly, recorded on 2026-08-30.
 * Ratchet: shrink this list as pages move to `src/lib/data/`, never grow it.
 */
const PAGE_DB_DEBT = new Set<string>(pageDbDebt);

interface SourceUnit {
  /** Repository-relative path with forward slashes. */
  file: string;
  source: ts.SourceFile;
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
