import { describe, expect, it } from "vitest";
import { adminLoginUrl, safeAdminRedirect } from "../admin-redirect";

describe("safeAdminRedirect", () => {
  it("keeps admin paths with their query", () => {
    expect(safeAdminRedirect("/admin/oauth/autoriser?client_id=x")).toBe(
      "/admin/oauth/autoriser?client_id=x"
    );
  });

  it("falls back to /admin for anything that could leave the site or loop", () => {
    for (const next of [
      null,
      "",
      "/",
      "https://evil.example",
      "//evil.example",
      "/admin/\\evil",
      "/admin/login",
    ]) {
      expect(safeAdminRedirect(next)).toBe("/admin");
    }
  });
});

describe("adminLoginUrl", () => {
  const base = "https://poligraph.fr/admin/affaires/abc/edit";

  it("garde la page demandée et sa requête dans next", () => {
    const url = adminLoginUrl("/admin/affaires/abc/edit", "?tab=sources", base);
    expect(url.pathname).toBe("/admin/login");
    expect(url.searchParams.get("next")).toBe("/admin/affaires/abc/edit?tab=sources");
    expect(safeAdminRedirect(url.searchParams.get("next"))).toBe(
      "/admin/affaires/abc/edit?tab=sources"
    );
  });

  it("garde l'écran de consentement OAuth, comme avant", () => {
    const url = adminLoginUrl("/admin/oauth/autoriser", "?client_id=x", base);
    expect(url.searchParams.get("next")).toBe("/admin/oauth/autoriser?client_id=x");
  });

  it("n'ajoute rien pour le tableau de bord", () => {
    expect(adminLoginUrl("/admin", "", base).search).toBe("");
  });
});
