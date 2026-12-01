import { describe, expect, it } from "vitest";
import {
  ADMIN_NAVIGATION_GROUPS,
  ADMIN_NAVIGATION,
  findAdminNavigationEntry,
  isAdminNavigationActive,
} from "./admin-navigation";

describe("admin navigation registry", () => {
  it("exposes the four work-oriented groups", () => {
    expect(ADMIN_NAVIGATION_GROUPS.map((group) => group.label)).toEqual([
      "À traiter",
      "Contenus",
      "Qualité et liaisons",
      "Opérations",
    ]);
  });

  it("keeps important routes unique and uses the unambiguous politician label", () => {
    const routes = ADMIN_NAVIGATION.map((entry) => entry.href);
    expect(new Set(routes).size).toBe(routes.length);
    expect(ADMIN_NAVIGATION.find((entry) => entry.id === "politicians")?.label).toBe(
      "Personnalités politiques"
    );
  });

  it("does not activate Affairs for its proposal sub-route", () => {
    const affairs = ADMIN_NAVIGATION.find((entry) => entry.id === "affairs")!;
    const proposals = ADMIN_NAVIGATION.find((entry) => entry.id === "proposals")!;
    expect(isAdminNavigationActive("/admin/affaires/propositions", affairs)).toBe(false);
    expect(isAdminNavigationActive("/admin/affaires/propositions", proposals)).toBe(true);
  });

  it("gives the deadlines sub-route its own entry", () => {
    const affairs = ADMIN_NAVIGATION.find((entry) => entry.id === "affairs")!;
    const deadlines = ADMIN_NAVIGATION.find((entry) => entry.id === "affair-deadlines")!;
    expect(isAdminNavigationActive("/admin/affaires/echeances", affairs)).toBe(false);
    expect(isAdminNavigationActive("/admin/affaires/echeances", deadlines)).toBe(true);
  });

  it("gives the shared cases their own entry, not the affairs one (#1479)", () => {
    const affairs = ADMIN_NAVIGATION.find((entry) => entry.id === "affairs")!;
    const cases = ADMIN_NAVIGATION.find((entry) => entry.id === "affair-cases")!;
    expect(isAdminNavigationActive("/admin/affaires/dossiers/abc", affairs)).toBe(false);
    expect(isAdminNavigationActive("/admin/affaires/dossiers/abc", cases)).toBe(true);
  });

  it("names the affair sub-routes in the breadcrumb, not the filtered affairs entry", () => {
    expect(findAdminNavigationEntry("/admin/affaires/echeances")?.label).toBe("Échéances");
    expect(findAdminNavigationEntry("/admin/affaires/propositions")?.label).toBe("Propositions");
    expect(findAdminNavigationEntry("/admin/affaires/abc")?.id).toBe("affairs");
  });

  it("activates the audit entry for its quality sub-route", () => {
    const audit = ADMIN_NAVIGATION.find((entry) => entry.id === "audit")!;
    expect(isAdminNavigationActive("/admin/audit/bio-quality", audit)).toBe(true);
  });

  it("badges the candidacies entry with its pending publications", () => {
    // Une candidature qui retient des mesures publiables demande une décision humaine, et rien
    // dans l'admin ne le disait : la file des mesures se vide quand elles sont toutes publiées.
    const candidates = ADMIN_NAVIGATION.find((entry) => entry.id === "candidates")!;
    expect(candidates.counterKey).toBe("candidacies.publicationPending");
  });

  it("points both relationship entries to explicit workbenches with distinct counters", () => {
    const articles = ADMIN_NAVIGATION.find((entry) => entry.id === "articles-affairs")!;
    const politicians = ADMIN_NAVIGATION.find((entry) => entry.id === "affairs-politicians")!;
    expect(articles.href).toBe("/admin/liaisons/articles-affaires");
    expect(politicians.href).toBe("/admin/liaisons/affaires-personnalites");
    expect(articles.counterKey).toBeUndefined();
    expect(politicians.counterKey).toBeUndefined();
    expect(isAdminNavigationActive("/admin/affair-matching/review", politicians)).toBe(true);
  });
  it("ne présente pas les stocks et les journaux comme des notifications", () => {
    for (const id of [
      "politicians",
      "articles-affairs",
      "affairs-politicians",
      "press-rejections",
    ]) {
      expect(ADMIN_NAVIGATION.find((entry) => entry.id === id)?.counterKey).toBeUndefined();
    }
    expect(ADMIN_NAVIGATION.find((entry) => entry.id === "affairs")?.counterKey).toBe(
      "drafts.affairs"
    );
  });
});
