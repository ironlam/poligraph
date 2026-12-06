vi.mock("@/lib/data/motions-de-censure", () => ({ getArticle493Motions: vi.fn() }));
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/data/presidential-reader-guides", () => ({
  getPresidentialReaderGuide: vi.fn(),
}));

import { getPresidentialReaderGuide } from "@/lib/data/presidential-reader-guides";
import { generateMetadata } from "../page";

const mockGet = vi.mocked(getPresidentialReaderGuide);

function props(slug = "zones-faibles-emissions") {
  return { params: Promise.resolve({ slug }) };
}

beforeEach(() => {
  mockGet.mockReset();
});

describe("métadonnées d'un repère présidentiel", () => {
  it("rend un repère substantiel indexable avec un canonical stable", async () => {
    mockGet.mockResolvedValue({
      slug: "zones-faibles-emissions",
      label: "Zone à faibles émissions (ZFE)",
      definition:
        "Une zone à faibles émissions limite la circulation des véhicules les plus polluants dans un périmètre défini.",
      indexable: true,
    } as never);

    const metadata = await generateMetadata(props());
    expect(metadata.robots).toBeUndefined();
    expect(metadata.alternates?.canonical).toBe(
      "/elections/presidentielle-2027/reperes/zones-faibles-emissions"
    );
    expect(String(metadata.title)).toContain("Zone à faibles émissions");
  });

  it("nomme le 49.3 et la motion de censure sans modifier son indexation", async () => {
    mockGet.mockResolvedValue({
      slug: "article-49-3",
      label: "Article 49.3 de la Constitution",
      definition: "Définition sourcée de la procédure.",
      indexable: true,
    } as never);
    const metadata = await generateMetadata(props("article-49-3"));
    expect(metadata.title).toBe("49.3 : définition, motion de censure et mesures pour 2027");
    expect(metadata.robots).toBeUndefined();
    expect(metadata.alternates?.canonical).toBe(
      "/elections/presidentielle-2027/reperes/article-49-3"
    );
  });

  it("garde un repère mince hors index", async () => {
    mockGet.mockResolvedValue({
      slug: "terme-court",
      label: "Terme court",
      definition: "Définition courte.",
      indexable: false,
    } as never);

    const metadata = await generateMetadata(props("terme-court"));
    expect(metadata.robots).toEqual({ index: false, follow: true });
  });

  it("garde une URL inconnue hors index", async () => {
    mockGet.mockResolvedValue(null);
    const metadata = await generateMetadata(props("inconnu"));
    expect(metadata.robots).toEqual({ index: false, follow: true });
  });
});
