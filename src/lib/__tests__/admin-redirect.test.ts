import { describe, expect, it } from "vitest";
import { adminLoginNext, safeAdminRedirect, withAdminFragment } from "../admin-redirect";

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

describe("adminLoginNext", () => {
  it("garde la page demandée et sa requête", () => {
    expect(adminLoginNext("/admin/retours", "?statut=tous")).toBe("/admin/retours?statut=tous");
    expect(adminLoginNext("/admin/politiques/abc", "")).toBe("/admin/politiques/abc");
    expect(adminLoginNext("/admin/oauth/autoriser", "?client_id=x")).toBe(
      "/admin/oauth/autoriser?client_id=x"
    );
  });

  it("ne détourne ni l'accueil ni la page de connexion", () => {
    expect(adminLoginNext("/admin", "")).toBeNull();
    expect(adminLoginNext("/admin/login", "?next=/admin/retours")).toBeNull();
    expect(adminLoginNext("/administration", "")).toBeNull();
  });

  it("donne une valeur que la page de connexion accepte", () => {
    const next = adminLoginNext("/admin/retours", "?statut=tous");
    expect(safeAdminRedirect(next)).toBe("/admin/retours?statut=tous");
  });
});

describe("withAdminFragment", () => {
  it("remet l'ancre perdue pendant le détour", () => {
    expect(withAdminFragment("/admin/retours", "#cmx123")).toBe("/admin/retours#cmx123");
  });

  it("ignore une ancre vide, déjà présente ou inattendue", () => {
    expect(withAdminFragment("/admin/retours", "")).toBe("/admin/retours");
    expect(withAdminFragment("/admin/retours", "#")).toBe("/admin/retours");
    expect(withAdminFragment("/admin/retours#a", "#b")).toBe("/admin/retours#a");
    expect(withAdminFragment("/admin/retours", "#a/../b")).toBe("/admin/retours");
    expect(withAdminFragment("/admin", null)).toBe("/admin");
  });
});
