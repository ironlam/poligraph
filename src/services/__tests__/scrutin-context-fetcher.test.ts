import { describe, expect, it, vi } from "vitest";
import { fetchScrutinContext } from "../scrutin-context-fetcher";

const TITLE = "sur l'ensemble du projet de loi de finances de fin de gestion pour 2026";

function dbWith(dossiers: Array<{ title: string; summary: string | null; slug: string }>) {
  return { legislativeDossier: { findMany: vi.fn().mockResolvedValue(dossiers) } };
}

describe("fetchScrutinContext, rapprochement par intitulé", () => {
  it("écarte le dossier du même texte annuel d'une autre année", async () => {
    const db = dbWith([
      {
        title: "Projet de loi de finances de fin de gestion pour 2024",
        summary: "Résumé 2024",
        slug: "fin-de-gestion-2024",
      },
    ]);
    const context = await fetchScrutinContext(TITLE, null, db, { skipScrape: true });
    expect(context.dossierSlug).toBeNull();
    expect(context.dossierTitle).toBeNull();
  });

  it("retient le dossier de la même année", async () => {
    const db = dbWith([
      {
        title: "Projet de loi de finances de fin de gestion pour 2024",
        summary: "Résumé 2024",
        slug: "fin-de-gestion-2024",
      },
      {
        title: "Projet de loi de finances de fin de gestion pour 2026",
        summary: "Résumé 2026",
        slug: "fin-de-gestion-2026",
      },
    ]);
    const context = await fetchScrutinContext(TITLE, null, db, { skipScrape: true });
    expect(context.dossierSlug).toBe("fin-de-gestion-2026");
  });

  it("rapproche toujours un intitulé sans année", async () => {
    const db = dbWith([
      {
        title: "Proposition de loi relative à la protection des enfants",
        summary: "Résumé",
        slug: "protection-des-enfants",
      },
    ]);
    const context = await fetchScrutinContext(
      "sur l'ensemble de la proposition de loi relative à la protection des enfants",
      null,
      db,
      { skipScrape: true }
    );
    expect(context.dossierSlug).toBe("protection-des-enfants");
  });

  it("lit les années au-delà de la coupe de l'intitulé à 150 caractères", async () => {
    const law =
      "projet de loi relatif à la programmation des investissements dans les infrastructures de transport ferroviaire, fluvial et routier et à la modernisation des réseaux pour la période 2026-2030";
    expect(law.indexOf("2026")).toBeGreaterThan(150);
    const db = dbWith([
      {
        title:
          "Projet de loi relatif à la programmation des investissements dans les infrastructures de transport pour la période 2024-2028",
        summary: "Résumé",
        slug: "programmation-2024-2028",
      },
    ]);
    const context = await fetchScrutinContext(`sur l'ensemble du ${law}`, null, db, {
      skipScrape: true,
    });
    expect(context.dossierSlug).toBeNull();
  });
});
