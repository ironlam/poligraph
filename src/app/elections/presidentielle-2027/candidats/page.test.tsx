import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/data/hub", () => ({ getHubCandidacyField: vi.fn() }));

import { getHubCandidacyField } from "@/lib/data/hub";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LISTING_VARIANT_NOINDEX_HEADERS } from "@/lib/seo/listing-variant-robots";
import { generateMetadata } from "./page";

const mockGetCandidacies = vi.mocked(getHubCandidacyField);

beforeEach(() => {
  mockGetCandidacies.mockReset();
  mockGetCandidacies.mockResolvedValue([
    {
      id: "c1",
      candidateName: "Alix Dupont",
      politicianSlug: "alix-dupont",
      photoUrl: null,
      blobPhotoUrl: null,
      status: "DECLARE",
      sourceUrl: "https://example.org/source",
      sourceLabel: "Le Monde",
      partyLabel: "Parti Test",
      partyColor: null,
      partyShortName: null,
      partyLogoUrl: null,
      measureCount: 1,
      themesCoveredCount: 1,
      programmeAbsence: null,
    },
  ]);
});

describe("metadata de l'annuaire présidentiel", () => {
  it("indexe la liste nue avec son canonical", async () => {
    const metadata = await generateMetadata();

    expect(metadata.robots).toBeUndefined();
    expect(metadata.alternates?.canonical).toBe("/elections/presidentielle-2027/candidats");
    expect(metadata.title).toEqual({
      absolute: "Candidats présidentielle 2027 : 1 déclaré (liste à jour)",
    });
  });

  it("garde le title par défaut tant qu'aucune candidature n'est annoncée", async () => {
    const [entry] = await getHubCandidacyField("presidentielle-2027");
    mockGetCandidacies.mockResolvedValue([{ ...entry!, status: "PRESSENTI" }]);

    const metadata = await generateMetadata();

    expect(metadata.title).toBe("Candidats à l'élection présidentielle 2027 : liste et programmes");
  });

  // The page is statically rendered (#1572): one HTML for every address. The filtered and sorted
  // variants are kept out of the index by an X-Robots-Tag header set at the edge.
  it.each(["statut", "q", "propositions", "tri"])(
    "passe la variante ?%s en noindex,follow par en-tête",
    (key) => {
      expect(LISTING_VARIANT_NOINDEX_HEADERS).toContainEqual({
        source: "/elections/presidentielle-2027/candidats",
        has: [{ type: "query", key }],
        headers: [{ key: "X-Robots-Tag", value: "noindex, follow" }],
      });
    }
  );

  it("ne lit aucun paramètre d'adresse, pour rester en cache", () => {
    const source = readFileSync(
      join(process.cwd(), "src/app/elections/presidentielle-2027/candidats/page.tsx"),
      "utf8"
    ).replace(/^\s*\/\/.*$/gm, "");
    expect(source).not.toContain("searchParams");
  });

  it("n'indexe pas un annuaire vide", async () => {
    mockGetCandidacies.mockResolvedValue([]);
    const metadata = await generateMetadata();

    expect(metadata.robots).toEqual({ index: false, follow: true });
  });
});
