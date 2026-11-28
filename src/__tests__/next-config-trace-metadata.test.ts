import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * A trace id written into the HTML makes every ISR regeneration differ from the cached copy, so
 * Vercel bills a full write even when the data is unchanged. withSentryConfig turns that injection
 * on; next.config.ts must turn it back off.
 */
describe("métadonnées de trace dans le HTML", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("n'injecte pas sentry-trace ni baggage quand Sentry est actif", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://public@o0.ingest.sentry.io/0");
    vi.resetModules();

    const { default: nextConfig } = await import("../../next.config");

    expect(nextConfig.experimental?.clientTraceMetadata).toBeUndefined();
  });
});
