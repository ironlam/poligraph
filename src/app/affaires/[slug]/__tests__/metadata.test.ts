import { describe, it, expect, vi, beforeEach } from "vitest";

// The lookup goes through db.affair.findFirst three times (slug, old slug, id).
const findFirst = vi.fn();
vi.mock("@/lib/db", () => ({ db: { affair: { findFirst: () => findFirst() } } }));
vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));

import { generateMetadata } from "@/app/affaires/[slug]/page";

const metadataFor = (slug: string) => generateMetadata({ params: Promise.resolve({ slug }) });

beforeEach(() => findFirst.mockReset());

describe("/affaires/[slug] metadata", () => {
  it("noindex une affaire inexistante au lieu de l'offrir à l'indexation", async () => {
    findFirst.mockResolvedValue(null);

    const m = await metadataFor("x-bidon");

    expect(m.title).toBe("Affaire non trouvée");
    expect(m.robots).toEqual({ index: false, follow: true });
  });

  it("laisse intacte la metadata d'une affaire existante", async () => {
    findFirst.mockResolvedValueOnce({
      slug: "affaire-reelle",
      title: "Affaire réelle",
      description: "Description de l'affaire.",
      involvement: "TEMOIN",
      createdAt: new Date("2026-06-01"),
      verifiedAt: new Date("2026-06-05"),
      updatedAt: new Date("2026-06-05"),
      events: [
        {
          status: "PUBLISHED",
          publishedAt: new Date("2026-11-30"),
          createdAt: new Date("2026-11-30"),
          updatedAt: new Date("2026-11-30"),
        },
      ],
      factsDate: new Date("2012-01-01"),
      fineAmount: null,
      partyAtTime: null,
      politician: { fullName: "Jean Dupont", slug: "jean-dupont" },
    });

    const m = await metadataFor("affaire-reelle");

    expect(m.title).toBe("Affaire réelle");
    expect(m.description).toBe("Description de l'affaire.");
    expect(m.alternates?.canonical).toBe("/affaires/affaire-reelle");
    expect(m.robots).toBeUndefined();
    expect(m.openGraph).toMatchObject({
      publishedTime: "2026-06-05T00:00:00.000Z",
      modifiedTime: "2026-11-30T00:00:00.000Z",
    });
  });
});

describe("/affaires/[slug] metadata, issue favorable", () => {
  it("annonce la relaxe avant la qualification dans le titre et la description", async () => {
    findFirst.mockResolvedValueOnce({
      slug: "affaire-relaxe",
      title: "Soupçons de favoritisme",
      description: "Le maire était poursuivi pour favoritisme.",
      status: "RELAXE",
      involvement: "DIRECT",
      createdAt: new Date("2026-06-01"),
      verifiedAt: new Date("2026-06-05"),
      updatedAt: new Date("2026-06-05"),
      events: [],
      factsDate: null,
      fineAmount: null,
      partyAtTime: null,
      politician: { fullName: "Jean Dupont", slug: "jean-dupont" },
    });

    const m = await metadataFor("affaire-relaxe");

    expect(m.title).toBe("Relaxe : Soupçons de favoritisme - Jean Dupont");
    expect(m.description).toBe("Relaxe. Le maire était poursuivi pour favoritisme.");
  });
});
