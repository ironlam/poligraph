import type { ServerEnv } from "./schema";

/**
 * Server-side environment, typed by `serverEnvSchema`.
 *
 * Each property is read from `process.env` when it is accessed, not when this module loads:
 * scripts load their `.env` after their imports, and tests change a variable between two calls.
 *
 * No `import "server-only"` on purpose. That package only exists inside Next, and this module is
 * reached by `src/lib/db.ts`, which every `tsx` script imports. In the browser a property reads as
 * `undefined`, as a direct read of `process.env` always did there, and ESLint refuses the import in a
 * `"use client"` file.
 */
export const env = new Proxy({} as Readonly<ServerEnv>, {
  get: (_target, name) => (typeof name === "string" ? process.env[name] : undefined),
});
