import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";

const PASSWORD = "mot-de-passe-de-test";
const basic = (credentials: string) => `Basic ${btoa(credentials)}`;

const call = (authorization?: string, path = "/parlement/votes") => {
  const headers = new Headers();
  if (authorization !== undefined) headers.set("authorization", authorization);
  return proxy(new NextRequest(`https://preview.poligraph.fr${path}`, { headers }), {
    waitUntil: () => {},
  } as never as Parameters<typeof proxy>[1]);
};

describe("proxy : protection des environnements hors production", () => {
  beforeEach(() => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("ADMIN_PASSWORD", PASSWORD);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("refuse une requête sans en-tête Authorization", async () => {
    const res = await call();
    expect(res?.status).toBe(401);
    expect(res?.headers.get("www-authenticate")).toBe('Basic realm="Staging"');
  });

  it("refuse un en-tête Authorization qui n'est pas du Basic", async () => {
    for (const header of ["Bearer x", "Digest abc", "Basic", "Basic ", "basic", "x"]) {
      const res = await call(header);
      expect(res?.status, header).toBe(401);
      expect(res?.headers.get("www-authenticate"), header).toBe('Basic realm="Staging"');
    }
  });

  it("refuse un Basic illisible au lieu de planter", async () => {
    const res = await call("Basic %%%");
    expect(res?.status).toBe(401);
  });

  it("refuse un mauvais mot de passe ou un mot de passe absent", async () => {
    for (const credentials of ["admin:faux", "admin:", "admin", `admin:${PASSWORD}x`]) {
      const res = await call(basic(credentials));
      expect(res?.status, credentials).toBe(401);
    }
  });

  it("laisse passer le bon mot de passe", async () => {
    const res = await call(basic(`admin:${PASSWORD}`));
    expect(res?.status).not.toBe(401);
  });

  it("accepte le schéma Basic quelle que soit sa casse", async () => {
    for (const scheme of ["basic", "BASIC"]) {
      const res = await call(`${scheme} ${btoa(`admin:${PASSWORD}`)}`);
      expect(res?.status, scheme).not.toBe(401);
    }
  });

  it("refuse tout quand aucun mot de passe n'est configuré", async () => {
    for (const expected of [undefined, ""]) {
      vi.stubEnv("ADMIN_PASSWORD", expected);
      for (const header of [
        basic("admin"),
        basic("admin:"),
        basic("admin:undefined"),
        "Basic %%%",
      ]) {
        const res = await call(header);
        expect(res?.status, `${expected} / ${header}`).toBe(401);
      }
    }
  });

  it("ne protège pas les routes d'API, qui ont leurs propres contrôles", async () => {
    const res = await call(undefined, "/api/v1/politiques");
    expect(res?.status).not.toBe(401);
  });

  it("ne demande rien en production", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    const res = await call();
    expect(res?.status).not.toBe(401);
  });
});
