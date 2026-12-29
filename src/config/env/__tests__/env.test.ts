import { afterEach, describe, expect, it, vi } from "vitest";
import { clientEnv } from "../client";
import { assertProductionEnv, checkProductionEnv } from "../schema";
import { env } from "../server";

const COMPLETE = {
  DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
  ADMIN_PASSWORD: "un-mot-de-passe",
  ADMIN_SESSION_SECRET: "0123456789abcdef0123456789abcdef",
  ADMIN_SESSION_KEY_ID: "prod-v1",
  ADMIN_SESSION_EPOCH: "3",
  ADMIN_TOTP_SECRET: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",
  CRON_SECRET: "un-secret",
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("env", () => {
  it("lit la variable au moment de l'accès, pas à l'import", () => {
    vi.stubEnv("MISTRAL_API_KEY", "premiere");
    expect(env.MISTRAL_API_KEY).toBe("premiere");

    vi.stubEnv("MISTRAL_API_KEY", "seconde");
    expect(env.MISTRAL_API_KEY).toBe("seconde");
  });

  it("rend undefined pour une variable optionnelle absente", () => {
    vi.stubEnv("BRAVE_API_KEY", undefined);
    expect(env.BRAVE_API_KEY).toBeUndefined();
  });
});

describe("clientEnv", () => {
  it("lit les variables publiques au moment de l'accès", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://exemple.test");
    expect(clientEnv.NEXT_PUBLIC_SITE_URL).toBe("https://exemple.test");
  });
});

describe("checkProductionEnv", () => {
  it("accepte un environnement de production complet", () => {
    expect(checkProductionEnv(COMPLETE)).toEqual([]);
  });

  it("ne réclame aucune variable optionnelle", () => {
    // Aucune clé de fournisseur, de newsletter ou de télémétrie : le build doit passer.
    expect(checkProductionEnv({ ...COMPLETE, MISTRAL_API_KEY: undefined })).toEqual([]);
  });

  it.each(Object.keys(COMPLETE))("signale %s quand elle manque", (name) => {
    expect(checkProductionEnv({ ...COMPLETE, [name]: undefined })).toEqual([`${name} : manquante`]);
  });

  it("traite une chaîne vide comme une variable absente", () => {
    expect(checkProductionEnv({ ...COMPLETE, CRON_SECRET: "" })).toEqual([
      "CRON_SECRET : manquante",
    ]);
  });

  it("refuse un secret de session trop court, comme le fait la connexion admin", () => {
    expect(checkProductionEnv({ ...COMPLETE, ADMIN_SESSION_SECRET: "trop-court" })).toEqual([
      "ADMIN_SESSION_SECRET : 32 octets au minimum",
    ]);
  });

  it("refuse une époque de session qui n'est pas un entier", () => {
    expect(checkProductionEnv({ ...COMPLETE, ADMIN_SESSION_EPOCH: "1.5" })).toEqual([
      "ADMIN_SESSION_EPOCH : entier attendu",
    ]);
  });

  it("refuse un secret de second facteur trop court ou hors base32", () => {
    for (const value of ["ABCDEFGH", "pas du base32 du tout !"]) {
      expect(checkProductionEnv({ ...COMPLETE, ADMIN_TOTP_SECRET: value })).toEqual([
        "ADMIN_TOTP_SECRET : secret base32 de 16 caractères au minimum",
      ]);
    }
  });

  it("ne cite jamais une valeur dans son rapport", () => {
    const report = checkProductionEnv({ ...COMPLETE, ADMIN_SESSION_SECRET: "valeur-secrete" });
    expect(report.join("\n")).not.toContain("valeur-secrete");
  });
});

describe("assertProductionEnv", () => {
  it("ne lève rien quand tout est là", () => {
    expect(() => assertProductionEnv(COMPLETE)).not.toThrow();
  });

  it("lève une erreur qui nomme chaque variable en défaut", () => {
    expect(() =>
      assertProductionEnv({ ...COMPLETE, DATABASE_URL: undefined, CRON_SECRET: undefined })
    ).toThrow(/DATABASE_URL : manquante[\s\S]*CRON_SECRET : manquante/);
  });
});
