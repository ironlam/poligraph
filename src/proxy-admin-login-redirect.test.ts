import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { safeAdminRedirect } from "@/lib/admin-redirect";

const call = (path: string) =>
  proxy(new NextRequest(`https://poligraph.fr${path}`), {
    waitUntil: () => {},
  } as never as Parameters<typeof proxy>[1]);

const loginTarget = (res: Response | undefined | null) => {
  expect(res?.status).toBe(307);
  const location = new URL(res!.headers.get("location")!);
  expect(location.origin).toBe("https://poligraph.fr");
  expect(location.pathname).toBe("/admin/login");
  return location.searchParams.get("next");
};

describe("proxy : retour à la page admin demandée après connexion", () => {
  beforeEach(() => {
    vi.stubEnv("VERCEL_ENV", "production");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("garde le chemin et la requête de la page demandée", async () => {
    for (const path of [
      "/admin/affaires/echeances",
      "/admin/affaires/cm1abc/edit",
      "/admin/affaires?statut=ENQUETE&page=2",
      "/admin/oauth/autoriser?client_id=x&state=y",
    ]) {
      const next = loginTarget(await call(path));
      expect(next, path).toBe(path);
      // The login page accepts what the proxy hands it, unchanged.
      expect(safeAdminRedirect(next), path).toBe(path);
    }
  });

  it("n'ajoute rien pour l'accueil admin", async () => {
    expect(loginTarget(await call("/admin"))).toBeNull();
  });

  it("ne redirige pas la page de connexion elle-même", async () => {
    const res = await call("/admin/login?next=/admin/affaires");
    expect(res?.headers.get("location") ?? null).toBeNull();
  });
});
