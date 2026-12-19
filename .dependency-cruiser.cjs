/**
 * Import rules between the layers of `src` (AGENTS.md, "Import direction" and "Where does my
 * code go?"). Run with `npm run check:deps`, and by the `Dependency rules` job in CI.
 *
 * A ban on a syntax is an ESLint rule (`guards/*` in eslint.config.mjs). A ban on who imports
 * whom lives here.
 */

/** Public pages that import the Prisma client. A ratchet: it shrinks, it never grows. */
const PAGE_DB_DEBT = require("./src/__tests__/architecture/page-db-debt.json");

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const NOT_SHIPPED = "/__tests__/|/__e2e__/|\\.(test|spec|stories)\\.tsx?$";

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment:
        "No import cycle, type-only imports included. A type read by two layers lives in src/types.",
      from: {},
      to: { circular: true },
    },
    {
      name: "config-is-a-leaf",
      severity: "error",
      comment:
        "src/config imports src/config, src/types, the generated Prisma client and src/lib/utils.ts, nothing else in src. A shared type goes in src/types.",
      from: { path: "^src/config/", pathNot: NOT_SHIPPED },
      to: {
        path: "^src/",
        pathNot: ["^src/config/", "^src/types/", "^src/generated/prisma", "^src/lib/utils\\.ts$"],
      },
    },
    {
      name: "component-not-to-service",
      severity: "error",
      comment:
        "A component never imports src/services: it types its props from src/types. Importing a service pulls the database client into the graph of a file that may ship to the browser.",
      from: { path: "^src/components/", pathNot: NOT_SHIPPED },
      to: { path: "^src/services/" },
    },
    {
      name: "public-page-not-to-db",
      severity: "error",
      comment:
        "A public page renders, src/lib/data queries: no import of @/lib/db in a page.tsx outside the admin. The pages listed in page-db-debt.json predate the rule.",
      from: {
        path: "^src/app/.*/page\\.tsx$|^src/app/page\\.tsx$",
        pathNot: ["^src/app/admin/", `^(${PAGE_DB_DEBT.map(escapeRegExp).join("|")})$`],
      },
      to: { path: "^src/lib/db\\.ts$" },
    },
    {
      name: "affairs-domain-is-pure",
      severity: "error",
      comment:
        "src/lib/<domain> holds pure rules: no database. Applied to the affairs domain first. The seven modules listed still import @/lib/db and move to src/services/affairs or src/lib/data next; no new one may.",
      from: {
        path: "^src/lib/affairs/",
        pathNot: [
          NOT_SHIPPED,
          "^src/lib/affairs/(blocking-decisions|close-moderation-reviews|publish-guard|replies)\\.ts$",
          "^src/lib/affairs/events/service\\.ts$",
          "^src/lib/affairs/monitoring/(queries|reconcile)\\.ts$",
        ],
      },
      to: { path: "^src/lib/db\\.ts$" },
    },
  ],
  options: {
    // Type-only imports are edges too: nine of the ten cycles found in the audit were made of them.
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
    doNotFollow: { path: "node_modules" },
    exclude: { path: "^src/generated/" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
    },
  },
};
