import { createHmac, randomBytes, timingSafeEqual } from "crypto";

/**
 * Time-based one-time codes (RFC 6238, SHA-1, 6 digits, 30-second steps): the settings every
 * authenticator app supports by default. No dependency: HMAC and base32 are a few lines each.
 */
export const TOTP_STEP_SECONDS = 30;
export const TOTP_DIGITS = 6;
/** Accept the previous and next step too, to absorb clock drift between phone and server. */
const DRIFT_STEPS = 1;
/** 80 bits, the RFC 4226 minimum. The generator below emits 160. */
export const TOTP_MIN_SECRET_BYTES = 10;

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

/** Decodes a base32 secret as authenticator apps show it (spaces, case and padding ignored). */
export function base32Decode(input: string): Buffer | null {
  const clean = input.replace(/[\s=]/g, "").toUpperCase();
  if (!clean || !/^[A-Z2-7]+$/.test(clean)) return null;
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    value = (value << 5) | BASE32_ALPHABET.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** True when `secret` decodes to a key long enough to be used. */
export function isUsableTotpSecret(secret: string | undefined): boolean {
  if (!secret) return false;
  const key = base32Decode(secret);
  return key !== null && key.length >= TOTP_MIN_SECRET_BYTES;
}

export function hotp(key: Buffer, counter: number): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", key).update(message).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, "0");
}

/** Checks a 6-digit code against the current step and its neighbours, in constant time. */
export function verifyTotp(secret: string, code: string, now: number = Date.now()): boolean {
  if (!/^\d{6}$/.test(code)) return false;
  const key = base32Decode(secret);
  if (!key || key.length < TOTP_MIN_SECRET_BYTES) return false;
  const step = Math.floor(now / 1000 / TOTP_STEP_SECONDS);
  const received = Buffer.from(code);
  let valid = false;
  // Every candidate is compared, so the time taken does not tell which step matched.
  for (let delta = -DRIFT_STEPS; delta <= DRIFT_STEPS; delta++) {
    const expected = Buffer.from(hotp(key, step + delta));
    if (timingSafeEqual(received, expected)) valid = true;
  }
  return valid;
}

/** A fresh 160-bit secret, base32, for `npm run admin:totp`. */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

/** The `otpauth://` link authenticator apps read from a QR code or a pasted link. */
export function totpProvisioningUri(secret: string, account: string, issuer: string): string {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: String(TOTP_DIGITS),
    period: String(TOTP_STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}
