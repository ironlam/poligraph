import bundled from "@/data/budget/court-register.json";
import { registerSchema, type CourtRegister } from "./court-register";
import { db } from "@/lib/db";
import { getDocumentaryAffairWhere } from "@/lib/affairs/public-filters";
import {
  PUBLIC_PARTY_TRACKED_CANDIDACY_WHERE,
  PUBLIC_POLITICIAN_WHERE,
} from "@/lib/api/public-contract";

export async function getCourtRegister(): Promise<CourtRegister> {
  try {
    const response = await fetch(
      "https://raw.githubusercontent.com/ironlam/poligraph/budget-vigilance-v1/src/data/budget/court-register.json",
      { next: { revalidate: 21600 }, signal: AbortSignal.timeout(4000) }
    );
    if (response.ok) {
      const remote = registerSchema.safeParse(await response.json());
      if (remote.success && remote.data.asOf >= bundled.asOf) return remote.data;
    }
  } catch {
    /* The edition served below carries the date of the last bundled check. */
  }
  return registerSchema.parse(bundled);
}

// Query the published file live: withdrawal, appeal and favorable outcomes must propagate.
const courtSources = {
  OR: [
    { url: { startsWith: "https://www.ccomptes.fr/" } },
    { url: { startsWith: "https://www.legifrance.gouv.fr/jufi/" } },
  ],
};
export async function getFinancialProceedings(sourceUrls?: string[]) {
  const cases = await db.affair.findMany({
    where: {
      ...getDocumentaryAffairWhere(["DIRECT"]),
      subjectLabel: null,
      jurisdictionOrder: "FINANCIER",
      politician: PUBLIC_POLITICIAN_WHERE,
      sources: {
        some: sourceUrls ? { AND: [courtSources, { url: { in: sourceUrls } }] } : courtSources,
      },
    },
    select: {
      slug: true,
      title: true,
      status: true,
      appeal: true,
      verdictDate: true,
      politician: { select: { fullName: true, slug: true } },
      partyAtTime: {
        select: {
          name: true,
          shortName: true,
          slug: true,
          _count: {
            select: {
              politicians: { where: PUBLIC_POLITICIAN_WHERE },
              candidacies: { where: PUBLIC_PARTY_TRACKED_CANDIDACY_WHERE },
            },
          },
        },
      },
      sources: {
        where: courtSources,
        select: { url: true, title: true },
        orderBy: { publishedAt: "desc" },
      },
    },
    orderBy: [{ politician: { fullName: "asc" } }, { slug: "asc" }],
  });
  return cases.map(({ partyAtTime, ...c }) => ({
    ...c,
    party:
      partyAtTime && (partyAtTime._count.politicians > 0 || partyAtTime._count.candidacies > 0)
        ? { name: partyAtTime.name, shortName: partyAtTime.shortName, slug: partyAtTime.slug }
        : null,
  }));
}
