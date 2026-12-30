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
 *
 * The same ratchet holds `src/lib/<domain>/`, pure since 2026-12-19 (AGENTS.md, "Where does my
 * code go?"). The modules that still import `@/lib/db` are listed in `lib-db-debt.json`: a module
 * missing from the list fails, and so does an entry that no longer imports the client or no
 * longer exists.
 */

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import pageDbDebt from "./page-db-debt.json";
import libDbDebt from "./lib-db-debt.json";

const ROOT = process.cwd();
const SRC = path.join(ROOT, "src");

/**
 * Public pages that import the Prisma client directly, recorded on 2026-08-30.
 * Ratchet: shrink this list as pages move to `src/lib/data/`, never grow it.
 */
const PAGE_DB_DEBT = new Set<string>(pageDbDebt);

/**
 * Modules of `src/lib/<domain>/` that import the Prisma client, recorded on 2026-12-30.
 * Ratchet: shrink this list as modules move to `src/lib/data/` or `src/services/`, never grow it.
 */
const LIB_DB_DEBT = new Set<string>(libDbDebt);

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

/** The Prisma client module, as a repository path without extension. */
const DB_MODULE = "src/lib/db";

/**
 * Whether an import specifier written in `file` points at the Prisma client: the alias, or a
 * relative path (`./db`, `../db`) that resolves to it.
 */
function targetsPrismaClient(file: string, specifier: string): boolean {
  if (specifier === "@/lib/db") return true;
  if (!specifier.startsWith(".")) return false;
  const target = path.posix
    .normalize(path.posix.join(path.posix.dirname(file), specifier))
    .replace(/\.(ts|tsx|js)$/, "")
    .replace(/\/index$/, "");
  return target === DB_MODULE;
}

function importsPrismaClient(unit: SourceUnit): ts.Node | null {
  let found: ts.Node | null = null;

  walkNodes(unit.source, (node) => {
    if (found) return;

    const specifier =
      ts.isImportDeclaration(node) || ts.isExportDeclaration(node)
        ? node.moduleSpecifier
        : ts.isCallExpression(node) &&
            node.expression.kind === ts.SyntaxKind.ImportKeyword &&
            node.arguments.length > 0
          ? node.arguments[0]
          : undefined;

    if (
      specifier &&
      ts.isStringLiteral(specifier) &&
      targetsPrismaClient(unit.file, specifier.text)
    ) {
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

  it("recognises the Prisma client behind the alias and behind a relative path", () => {
    expect(targetsPrismaClient("src/lib/sync/run-marker.ts", "@/lib/db")).toBe(true);
    expect(targetsPrismaClient("src/lib/sync/run-marker.ts", "../db")).toBe(true);
    expect(targetsPrismaClient("src/lib/name-matching.ts", "./db")).toBe(true);
    expect(targetsPrismaClient("src/lib/name-matching.ts", "./db.ts")).toBe(true);
    expect(targetsPrismaClient("src/lib/sync/run-marker.ts", "./db")).toBe(false);
    expect(targetsPrismaClient("src/lib/data/x.ts", "@/lib/db-utils")).toBe(false);
  });

  describe("domain modules data access", () => {
    // src/lib/data reads and src/lib/db is the client: both may import it.
    const domainModules = UNITS.filter(
      (u) =>
        u.file.startsWith("src/lib/") &&
        !u.file.startsWith("src/lib/data/") &&
        !u.file.startsWith("src/lib/db/") &&
        u.file !== "src/lib/db.ts"
    );

    it("keeps new domain modules off the database", () => {
      const added = domainModules
        .filter((u) => !LIB_DB_DEBT.has(u.file) && importsPrismaClient(u) !== null)
        .map((u) => u.file);

      expect(
        added,
        `src/lib/<domain> holds pure rules. Move the database access to src/lib/data/ (a read) or src/services/<domain>/ (a write):\n${added.join("\n")}`
      ).toEqual([]);
    });

    it("shrinks the debt list as modules migrate", () => {
      const settled = [...LIB_DB_DEBT].filter((file) => {
        const unit = domainModules.find((u) => u.file === file);
        return unit !== undefined && importsPrismaClient(unit) === null;
      });
      expect(
        settled,
        `These modules no longer import the Prisma client. Remove them from lib-db-debt.json:\n${settled.join("\n")}`
      ).toEqual([]);

      const vanished = [...LIB_DB_DEBT].filter(
        (file) => !domainModules.some((u) => u.file === file)
      );
      expect(vanished, "lib-db-debt.json names modules that no longer exist").toEqual([]);
    });
  });
});
