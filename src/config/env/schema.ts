/**
 * Environment variables the application reads, described once.
 *
 * Read them through `env` (./server) or `clientEnv` (./client), never through `process.env`
 * directly: an ESLint rule refuses it outside this folder. The exceptions are the names the
 * platform injects (`NODE_ENV`, `NEXT_RUNTIME`, `NEXT_PHASE`, `VERCEL_*`, `GITHUB_SHA`...), which
 * stay literal because Next replaces some of them at build time.
 *
 * Every variable is optional here, so a missing key never breaks a build, a test or a script.
 * The few that production cannot run without are listed in `productionEnvSchema` and checked by
 * `checkProductionEnv`, which `next.config.ts` calls when the build targets production.
 *
 * Only relative imports and zod: `next.config.ts` loads this file before path aliases exist.
 */
import { z } from "zod";

const text = z.string().optional();

export const serverEnvSchema = z.object({
  // Database
  DATABASE_URL: text,
  DATABASE_SSL: text,
  DATABASE_POOL_MAX: text,

  // Admin authentication and machine tokens
  ADMIN_PASSWORD: text,
  ADMIN_SESSION_SECRET: text,
  ADMIN_SESSION_KEY_ID: text,
  ADMIN_SESSION_EPOCH: text,
  ADMIN_SESSION_PREVIOUS_SECRET: text,
  ADMIN_SESSION_PREVIOUS_KEY_ID: text,
  ADMIN_SESSION_PREVIOUS_ISSUED_BEFORE: text,
  ADMIN_TOTP_SECRET: text,
  CRON_SECRET: text,
  VEILLE_TOKEN: text,
  ADMIN_WEBHOOK_URL: text,
  MCP_OAUTH_SECRET: text,
  MCP_OAUTH_EPOCH: text,
  MCP_OAUTH_CLIENT_HOSTS: text,

  // Rate limiting
  UPSTASH_REDIS_REST_URL: text,
  UPSTASH_REDIS_REST_TOKEN: text,
  POLIGRAPH_API_KV_REST_API_URL: text,
  POLIGRAPH_API_KV_REST_API_TOKEN: text,
  PRESIDENTIAL_SEARCH_DAILY_EMBEDDING_LIMIT: text,
  PRESIDENTIAL_SEARCH_MONTHLY_EMBEDDING_LIMIT: text,

  // Model providers and external sources
  ANTHROPIC_API_KEY: text,
  MISTRAL_API_KEY: text,
  VOYAGE_API_KEY: text,
  GOOGLE_FACTCHECK_API_KEY: text,
  BRAVE_API_KEY: text,
  OPENSANCTIONS_API_KEY: text,
  GITHUB_TOKEN: text,
  INDEXNOW_KEY: text,
  BLOB_READ_WRITE_TOKEN: text,
  JUDILIBRE_BASE_URL: text,
  JUDILIBRE_OAUTH_URL: text,
  JUDILIBRE_CLIENT_ID: text,
  JUDILIBRE_CLIENT_SECRET: text,
  JUDILIBRE_API_KEY: text,

  // Jobs
  INNGEST_EVENT_KEY: text,
  INNGEST_SIGNING_KEY: text,
  IMPACT_REGEN_PER_RUN: text,
  PIPELINE_DIGEST_EMAIL: text,
  POLICY_TITLE_AMENDMENTS_SAFETY_CAP: text,
  POLICY_TITLE_LINK_LIMIT: text,
  POLICY_TITLE_GENERATE_LIMIT: text,
  POLICY_TITLE_APPROVE_LIMIT: text,
  POLICY_TITLE_APPROVE_MIN_AGE_HOURS: text,

  // Newsletter
  NEWSLETTER_ENABLED: text,
  NEWSLETTER_DRY_RUN: text,
  NEWSLETTER_TEST_EMAIL: text,
  MAILJET_API_KEY: text,
  MAILJET_SECRET_KEY: text,
  MAILJET_LIST_ID: text,
  MAILJET_SENDER_EMAIL: text,
  MAILJET_SENDER_NAME: text,
  MAILJET_WEBHOOK_SECRET: text,

  // Social publishing
  SOCIAL_AUTO_POST: text,
  SOCIAL_DAILY_CAP: text,
  SOCIAL_X_MAX_CHARS: text,
  SLACK_SOCIAL_WEBHOOK_URL: text,
  TWITTER_API_KEY: text,
  TWITTER_API_SECRET: text,
  TWITTER_ACCESS_TOKEN: text,
  TWITTER_ACCESS_TOKEN_SECRET: text,
  TWITTER_HANDLE: text,
  BLUESKY_HANDLE: text,
  BLUESKY_APP_PASSWORD: text,

  // Monitoring and analytics
  SENTRY_DSN: text,
  UMAMI_EXCLUDE_SIGNATURE: text,
  DB_READ_TELEMETRY: text,
  DB_READ_SAMPLE_RATE: text,
  DB_READ_MAX_EVENTS: text,
  DB_READ_WINDOW_MS: text,
  DB_READ_CONTEXT: text,
  DB_READ_ENVIRONMENT: text,
});

export const clientEnvSchema = z.object({
  NEXT_PUBLIC_SITE_URL: text,
  NEXT_PUBLIC_SENTRY_DSN: text,
  NEXT_PUBLIC_SENTRY_ENABLED: text,
  NEXT_PUBLIC_UMAMI_URL: text,
  NEXT_PUBLIC_UMAMI_WEBSITE_ID: text,
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;
export type ClientEnv = z.infer<typeof clientEnvSchema>;

const required = z.string({ error: "manquante" }).min(1, "manquante");

/**
 * What production cannot run without. The session rules repeat the ones `src/lib/auth-token.ts`
 * applies at sign-in, so a bad value stops the deployment instead of the first admin login.
 */
export const productionEnvSchema = z.object({
  DATABASE_URL: required,
  ADMIN_PASSWORD: required,
  ADMIN_SESSION_SECRET: required.refine(
    (value) => Buffer.byteLength(value, "utf8") >= 32,
    "32 octets au minimum"
  ),
  ADMIN_SESSION_KEY_ID: required.regex(/^[A-Za-z0-9_-]{1,64}$/, "format invalide"),
  ADMIN_SESSION_EPOCH: required.regex(/^(0|[1-9][0-9]*)$/, "entier attendu"),
  // Same rule as `isUsableTotpSecret` in src/lib/totp.ts (no import: path aliases are not
  // available here): base32, 16 characters (80 bits) at least. `npm run admin:totp` makes one.
  ADMIN_TOTP_SECRET: required.refine(
    (value) => /^[A-Z2-7]{16,}=*$/.test(value.replace(/\s/g, "").toUpperCase()),
    "secret base32 de 16 caractères au minimum"
  ),
  CRON_SECRET: required,
});

/**
 * Problems found in `source`, as `NAME : reason`. Names only, never a value: the result ends up
 * in a build log. An empty string counts as absent, which is how `.env.example` ships its keys.
 */
export function checkProductionEnv(source: Record<string, string | undefined>): string[] {
  const candidate: Record<string, string | undefined> = {};
  for (const name of Object.keys(productionEnvSchema.shape)) {
    candidate[name] = source[name] === "" ? undefined : source[name];
  }

  const result = productionEnvSchema.safeParse(candidate);
  if (result.success) return [];
  return result.error.issues.map((issue) => `${issue.path.join(".")} : ${issue.message}`);
}

/** Throws when `source` cannot carry a production deployment. Called by `next.config.ts`. */
export function assertProductionEnv(source: Record<string, string | undefined>): void {
  const problems = checkProductionEnv(source);
  if (problems.length === 0) return;
  throw new Error(
    `Variables d'environnement à corriger avant de déployer en production :\n` +
      problems.map((problem) => `  ${problem}`).join("\n")
  );
}
