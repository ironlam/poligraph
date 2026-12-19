import { cache } from "react";
import { db } from "@/lib/db";
import { PRESIDENTIELLE_2027_SLUG } from "@/lib/presidentielle/themes";
import { SENATORIALES_2026_SLUG } from "@/lib/data/senatoriales";
import { vueCandidatures } from "@/lib/elections/vue-candidatures";

/**
 * Slugs of the election pages prebuilt at build time, the most recent first; the others render on
 * their first request.
 */
export async function getPrebuiltElectionSlugs(): Promise<string[]> {
  const elections = await db.election.findMany({
    select: { slug: true },
    where: {
      type: { not: "MUNICIPALES" },
      // Elections with a dedicated portal: the static route wins at request time, so
      // prerendering the generic template for them builds a page nobody can reach.
      slug: { notIn: [PRESIDENTIELLE_2027_SLUG, SENATORIALES_2026_SLUG] },
    },
    take: 50,
    orderBy: { round1Date: "desc" },
  });
  return elections.map((e) => e.slug);
}

/** The election shown on `/elections/[slug]`, with its rounds and candidacies. One read per request. */
export const getElectionForPage = cache(async function getElectionForPage(slug: string) {
  const election = await db.election.findUnique({
    where: { slug },
    include: {
      rounds: {
        orderBy: { round: "asc" },
      },
    },
  });
  if (!election) return null;

  // Municipal elections have 500K+ candidacies — skip loading them here.
  // They have dedicated portals (e.g., /elections/municipales-2026/).
  if (election.type === "MUNICIPALES") {
    const totalCandidacies = await db.candidacy.count({
      where: { electionId: election.id },
    });
    return {
      ...election,
      candidacies: [] as never[],
      totalCandidacies,
      resultatsAgreges: false,
    };
  }

  const totalCandidacies = await db.candidacy.count({ where: { electionId: election.id } });
  const { resultatsAgreges, liste } = vueCandidatures(slug, totalCandidacies);
  if (!liste) {
    return { ...election, candidacies: [] as never[], totalCandidacies, resultatsAgreges };
  }

  const candidaciesRaw = await db.candidacy.findMany({
    where: { electionId: election.id },
    include: {
      politician: {
        select: {
          id: true,
          slug: true,
          fullName: true,
          photoUrl: true,
          civility: true,
        },
      },
      party: {
        select: {
          id: true,
          slug: true,
          shortName: true,
          color: true,
        },
      },
    },
    orderBy: { candidateName: "asc" },
    // CANDIDACIES_LIST_MAX, written as a literal: the read-bounds guard only proves literals.
    take: 500,
  });
  // Prisma Decimal ne traverse pas la frontière RSC, on serialize ici.
  const candidacies = candidaciesRaw.map((c) => ({
    ...c,
    round1Pct: c.round1Pct == null ? null : Number(c.round1Pct),
    round2Pct: c.round2Pct == null ? null : Number(c.round2Pct),
    partyLabel: resultatsAgreges && c.partyLabel ? `nuance ${c.partyLabel}` : c.partyLabel,
  }));

  return { ...election, candidacies, totalCandidacies, resultatsAgreges };
});
