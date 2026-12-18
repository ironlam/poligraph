import type { ClientEnv } from "./schema";

/**
 * Public environment, readable from the browser and from the server.
 *
 * Each name is written out in full: Next only inlines a `NEXT_PUBLIC_*` variable into the client
 * bundle when it meets the name spelled out after `process.env`. The schema is imported as a type
 * so that zod stays out of that bundle. Adding a key to `clientEnvSchema` without a getter here is a
 * type error.
 */
export const clientEnv: { readonly [Name in keyof Required<ClientEnv>]: string | undefined } = {
  get NEXT_PUBLIC_SITE_URL() {
    return process.env.NEXT_PUBLIC_SITE_URL;
  },
  get NEXT_PUBLIC_SENTRY_DSN() {
    return process.env.NEXT_PUBLIC_SENTRY_DSN;
  },
  get NEXT_PUBLIC_SENTRY_ENABLED() {
    return process.env.NEXT_PUBLIC_SENTRY_ENABLED;
  },
  get NEXT_PUBLIC_UMAMI_URL() {
    return process.env.NEXT_PUBLIC_UMAMI_URL;
  },
  get NEXT_PUBLIC_UMAMI_WEBSITE_ID() {
    return process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID;
  },
};
