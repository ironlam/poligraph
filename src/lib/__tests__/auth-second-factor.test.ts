import { afterEach, describe, expect, it, vi } from "vitest";

const envMock = vi.hoisted(() => ({ env: { ADMIN_TOTP_SECRET: undefined as string | undefined } }));
vi.mock("@/config/env/server", () => envMock);
vi.mock("next/headers", () => ({ cookies: vi.fn() }));

import { verifySecondFactor } from "../auth";
import { base32Encode, hotp } from "../totp";

const SECRET = base32Encode(Buffer.from("12345678901234567890"));

afterEach(() => {
  envMock.env.ADMIN_TOTP_SECRET = undefined;
  vi.unstubAllEnvs();
});

describe("verifySecondFactor", () => {
  it("requires the current code when a secret is configured", () => {
    envMock.env.ADMIN_TOTP_SECRET = SECRET;
    const current = hotp(Buffer.from("12345678901234567890"), Math.floor(Date.now() / 30_000));
    expect(verifySecondFactor(current)).toBe(true);
    expect(verifySecondFactor(undefined)).toBe(false);
    expect(verifySecondFactor("abcdef")).toBe(false);
  });

  it("refuses every login in production when the secret is missing", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    expect(verifySecondFactor("123456")).toBe(false);
  });

  it("lets the password alone through outside production when no secret is set", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    expect(verifySecondFactor(undefined)).toBe(true);
  });
});
