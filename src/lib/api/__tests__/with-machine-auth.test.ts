import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { presentedToken, refusalReason } from "../with-machine-auth";

const SECRET = "a".repeat(64);

describe("refusalReason", () => {
  const admin = process.env.ADMIN_PASSWORD;
  beforeEach(() => {
    process.env.ADMIN_PASSWORD = "mot-de-passe-admin-assez-long-pour-le-test";
  });
  afterEach(() => {
    process.env.ADMIN_PASSWORD = admin;
  });

  it("lets the right token pass", () => {
    expect(refusalReason(SECRET, SECRET)).toBeNull();
  });

  it("names an unset or short secret before looking at the token", () => {
    expect(refusalReason(undefined, SECRET)).toBe("secret non défini");
    expect(refusalReason("court", "court")).toBe("secret trop court (5 caractères)");
  });

  it("refuses a secret equal to the admin password, even with the matching token", () => {
    const admin = process.env.ADMIN_PASSWORD as string;
    expect(refusalReason(admin, admin)).toBe("secret identique au mot de passe admin");
  });

  it("tells a missing token from a wrong one, with lengths and never values", () => {
    expect(refusalReason(SECRET, "")).toBe("jeton absent (ni Bearer ni X-Machine-Token)");
    const reason = refusalReason(SECRET, `${SECRET}\n`);
    expect(reason).toBe("jeton différent (reçu 65 caractères, attendu 64)");
    expect(reason).not.toContain(SECRET);
  });
});

describe("presentedToken", () => {
  it("reads the Bearer of Authorization first", () => {
    const headers = new Headers({ authorization: "Bearer abc", "x-machine-token": "xyz" });
    expect(presentedToken(headers)).toBe("abc");
  });

  it("falls back to X-Machine-Token when Authorization is absent or not Bearer", () => {
    expect(presentedToken(new Headers({ "x-machine-token": "xyz" }))).toBe("xyz");
    expect(
      presentedToken(new Headers({ authorization: "Basic eA==", "x-machine-token": "xyz" }))
    ).toBe("xyz");
    expect(presentedToken(new Headers())).toBe("");
  });
});
