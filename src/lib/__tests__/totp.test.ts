import { describe, expect, it } from "vitest";
import {
  base32Decode,
  base32Encode,
  generateTotpSecret,
  hotp,
  isUsableTotpSecret,
  totpProvisioningUri,
  verifyTotp,
} from "../totp";

// RFC 6238 appendix B: SHA-1 key "12345678901234567890", 8-digit vectors truncated to 6 digits.
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));

describe("base32", () => {
  it("round-trips and tolerates spaces, lower case and padding", () => {
    const bytes = Buffer.from("12345678901234567890");
    const encoded = base32Encode(bytes);
    expect(encoded).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(base32Decode(encoded.toLowerCase().replace(/(.{4})/g, "$1 ") + "==")).toEqual(bytes);
  });

  it("refuses characters outside the alphabet", () => {
    expect(base32Decode("ABC1")).toBeNull();
    expect(base32Decode("")).toBeNull();
  });
});

describe("hotp / verifyTotp", () => {
  it("matches the RFC 6238 SHA-1 vectors", () => {
    const key = Buffer.from("12345678901234567890");
    expect(hotp(key, Math.floor(59 / 30))).toBe("287082");
    expect(hotp(key, Math.floor(1111111109 / 30))).toBe("081804");
    expect(hotp(key, Math.floor(2000000000 / 30))).toBe("279037");
  });

  it("accepts the current step and one step of drift, nothing further", () => {
    const now = 1111111109 * 1000;
    expect(verifyTotp(RFC_SECRET, "081804", now)).toBe(true);
    expect(verifyTotp(RFC_SECRET, "081804", now + 30_000)).toBe(true);
    expect(verifyTotp(RFC_SECRET, "081804", now - 30_000)).toBe(true);
    expect(verifyTotp(RFC_SECRET, "081804", now + 90_000)).toBe(false);
  });

  it("refuses malformed codes and short or invalid secrets", () => {
    const now = 1111111109 * 1000;
    expect(verifyTotp(RFC_SECRET, "81804", now)).toBe(false);
    expect(verifyTotp(RFC_SECRET, "08180a", now)).toBe(false);
    expect(verifyTotp("ABCDEFGH", "081804", now)).toBe(false);
    expect(verifyTotp("not base32!", "081804", now)).toBe(false);
  });
});

describe("secret helpers", () => {
  it("generates usable 160-bit secrets", () => {
    const secret = generateTotpSecret();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(isUsableTotpSecret(secret)).toBe(true);
    expect(isUsableTotpSecret("ABCDEFGH")).toBe(false);
    expect(isUsableTotpSecret(undefined)).toBe(false);
  });

  it("builds an otpauth link apps can read", () => {
    const uri = totpProvisioningUri("JBSWY3DPEHPK3PXP", "admin", "Poligraph");
    expect(uri.startsWith("otpauth://totp/Poligraph%3Aadmin?")).toBe(true);
    expect(uri).toContain("secret=JBSWY3DPEHPK3PXP");
    expect(uri).toContain("issuer=Poligraph");
  });
});
