import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import { PUBLIC_PRESIDENTIAL_MEASURE_WHERE } from "@/lib/presidentielle/publication";
import {
  PRESIDENTIELLE_2027_SLUG,
  PRESIDENTIAL_ELECTION_ID_TAG,
} from "@/lib/presidentielle/themes";

/**
 * A link is shown when its measure is public, has a candidacy, and was reviewed on the measure's
 * current published revision: a review of a previous wording is not evidence for the current one.
 * Shared by the dossier page and by the dossier sitemap, which must count the same links.
 */
function isShownLink(link: {
  applicableRevisionId: string;
  measure: { publishedRevisionId: string | null; candidacy: { politician: unknown } | null };
}): boolean {
  return (
    Boolean(link.measure.candidacy?.politician) &&
    link.applicableRevisionId === link.measure.publishedRevisionId
  );
}

async function getPresidentialElectionId(): Promise<string | null> {
  const election = await db.election.findUnique({
    where: { slug: PRESIDENTIELLE_2027_SLUG },
    select: { id: true },
  });
  return election?.id ?? null;
}

export async function getDossierProgrammes(dossierId: string) {
  "use cache";
  cacheTag(PRESIDENTIAL_ELECTION_ID_TAG);
  cacheLife("synced");
  const electionId = await getPresidentialElectionId();
  if (!electionId) return [];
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
  return links
    .flatMap((link) => {
      const politician = link.measure.candidacy?.politician;
      if (!politician || !isShownLink(link)) return [];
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

/**
 * Dossiers whose page lists at least one programme measure, for the dossier sitemap. Bounded by
 * the reviewed links of one election (a few hundred on 2026-12-08), not by the dossier corpus.
 * Cached under the same tags as `getDossierProgrammes`: they propagate to the sitemap shard, so a
 * measure unpublished or a link removed refreshes the sitemap together with the page's verdict.
 */
export async function getDossierIdsWithProgrammes(): Promise<string[]> {
  "use cache";
  cacheTag(PRESIDENTIAL_ELECTION_ID_TAG);
  cacheLife("synced");
  const electionId = await getPresidentialElectionId();
  if (!electionId) return [];
  cacheTag("dossiers", `election-measures:${electionId}`, `election-candidacies:${electionId}`);
  const links = await db.measureDossierLink.findMany({
    where: { measure: { is: { ...PUBLIC_PRESIDENTIAL_MEASURE_WHERE, electionId } } },
    select: {
      dossierId: true,
      applicableRevisionId: true,
      measure: {
        select: {
          publishedRevisionId: true,
          candidacy: { select: { politician: { select: { id: true } } } },
        },
      },
    },
  });
  return [...new Set(links.filter(isShownLink).map((link) => link.dossierId))];
}
