import { cleanup, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PartySpeakingTime } from "@/types/speaking-time";

const mocks = vi.hoisted(() => ({
  getPartySpeakingTime: vi.fn(),
  isFeatureEnabled: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("@/lib/data/speaking-time", () => ({
  getPartySpeakingTime: () => mocks.getPartySpeakingTime(),
}));
vi.mock("@/lib/feature-flags", () => ({
  isFeatureEnabled: (name: string) => mocks.isFeatureEnabled(name),
}));
vi.mock("next/navigation", () => ({ notFound: () => mocks.notFound() }));

import PartySpeakingTimePage, { generateMetadata } from "../page";

function view(): PartySpeakingTime {
  return {
    firstMonth: "2025-01",
    lastMonth: "2025-12",
    monthCount: 12,
    countedSeconds: 1000,
    executive: { seconds: 280, share: 0.28, labels: ["Ministre", "Premier Ministre"] },
    spansNightRule: false,
    presidentOutsideDebateSeconds: 45 * 3600,
    listed: [
      {
        label: "Rassemblement national",
        seconds: 132,
        share: 0.132,
        partySlug: "rassemblement-national",
      },
      { label: "Divers Droite", seconds: 50, share: 0.05, partySlug: null },
    ],
    others: [{ label: "Autre", seconds: 2, share: 0.002, partySlug: null }],
    sources: [
      {
        title: "TP déc.",
        url: "https://www.data.gouv.fr/datasets/temps-de-parole/",
        publishedAt: "2026-02-25",
      },
    ],
  };
}

describe("/statistiques/temps-de-parole", () => {
  beforeEach(() => {
    cleanup();
    mocks.isFeatureEnabled.mockResolvedValue(true);
    mocks.getPartySpeakingTime.mockResolvedValue(view());
  });

  it("montre l'exécutif à part, les parts, l'avertissement et la source", async () => {
    render(await PartySpeakingTimePage());
    expect(screen.getByRole("rowheader", { name: /Exécutif/ })).toBeTruthy();
    expect(screen.getAllByText(/^28,0\s%$/).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Rassemblement national" }).getAttribute("href")).toBe(
      "/partis/rassemblement-national"
    );
    expect(screen.queryByRole("link", { name: "Divers Droite" })).toBeNull();
    expect(screen.getByText(/Ce n'est pas le décompte de l'Arcom/)).toBeTruthy();
    expect(screen.getByText(/hors débat politique national/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /data\.gouv\.fr/ }).getAttribute("href")).toBe(
      "https://www.data.gouv.fr/datasets/temps-de-parole/"
    );
    // The folded affiliations stay in the served HTML.
    expect(screen.getByRole("rowheader", { name: "Autre" })).toBeTruthy();
  });

  it("signale une période à cheval sur le changement de la nuit", async () => {
    mocks.getPartySpeakingTime.mockResolvedValue({ ...view(), spansNightRule: true });
    render(await PartySpeakingTimePage());
    expect(screen.getByText(/entre minuit et 5 h 59/)).toBeTruthy();
  });

  it("indexe la page dès qu'un fichier est importé, pas avant", async () => {
    expect((await generateMetadata()).robots).toBeUndefined();
    mocks.getPartySpeakingTime.mockResolvedValue(null);
    expect((await generateMetadata()).robots).toEqual({ index: false, follow: true });
    render(await PartySpeakingTimePage());
    expect(screen.getByText("Premier relevé attendu")).toBeTruthy();
  });

  it("n'existe pas quand la rubrique statistiques est coupée", async () => {
    mocks.isFeatureEnabled.mockResolvedValue(false);
    await expect(PartySpeakingTimePage()).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
