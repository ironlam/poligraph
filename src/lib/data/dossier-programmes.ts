import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import { PUBLIC_PRESIDENTIAL_MEASURE_WHERE } from "@/lib/presidentielle/publication";
import {
  PRESIDENTIELLE_2027_SLUG,
  PRESIDENTIAL_ELECTION_ID_TAG,
} from "@/lib/presidentielle/themes";

export async function getDossierProgrammes(dossierId: string) {
  "use cache";
  cacheTag(PRESIDENTIAL_ELECTION_ID_TAG);
  cacheLife("synced");
  const election = await db.election.findUnique({
    where: { slug: PRESIDENTIELLE_2027_SLUG },
    select: { id: true },
  });
  if (!election) return [];
  const electionId = election.id;
  cacheTag("dossiers", `election-measures:${electionId}`, `election-candidacies:${electionId}`);
  const links = await db.measureDossierLink.findMany({
    where: {
      dossierId,
      measure: { is: { ...PUBLIC_PRESIDENTIAL_MEASURE_WHERE, electionId } },
    },
    select: {
      applicableRevisionId: true,
      measureQuote: true,
      rationale: true,
      measure: {
        select: {
          slug: true,
          publishedRevisionId: true,
          candidacy: { select: { politician: { select: { slug: true, fullName: true } } } },
        },
      },
    },
  });
  // A review of a previous wording is not evidence for the current published revision.
  return links
    .flatMap((link) => {
      const politician = link.measure.candidacy?.politician;
      if (!politician || link.applicableRevisionId !== link.measure.publishedRevisionId) return [];
      return [
        {
          slug: link.measure.slug,
          quote: link.measureQuote,
          rationale: link.rationale,
          candidateSlug: politician.slug,
          candidateName: politician.fullName,
        },
      ];
    })
    .sort(
      (a, b) => a.candidateName.localeCompare(b.candidateName, "fr") || a.slug.localeCompare(b.slug)
    );
}
