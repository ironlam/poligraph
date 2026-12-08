import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import {
  buildCandidateDeclarations,
  summarizeCandidateDeclarations,
  type CandidateDeclarations,
  type DeclarationTotals,
} from "@/lib/presidentielle/hatvp-declarations";
import { getPublicPresidentialCandidates } from "./presidential-candidates-public";

export type CandidateDeclarationsRow = CandidateDeclarations & {
  candidacyId: string;
  name: string;
  /** Slug of the candidate fiche, null for a candidacy with no linked politician. */
  slug: string | null;
  partyLabel: string | null;
  accentColor: string | null;
};

export type PresidentialHatvpDeclarations = {
  /** Every published, running candidacy, by surname: one with nothing published stays listed. */
  candidates: CandidateDeclarationsRow[];
  totals: DeclarationTotals;
  /** Last change of a listed declaration, the date the sitemap gives for the page. */
  lastUpdatedAt: Date | null;
};

/**
 * Plain async so the assembly stays integration-testable; the cached wrapper below is what a
 * page calls.
 */
export async function loadPresidentialHatvpDeclarations(
  electionSlug: string
): Promise<PresidentialHatvpDeclarations> {
  const candidacies = (await getPublicPresidentialCandidates(electionSlug)).filter(
    (candidate) => candidate.status !== "RETIRE"
  );
  const slugs = candidacies.flatMap((candidate) => candidate.politicianSlug ?? []);

  const politicians =
    slugs.length === 0
      ? []
      : await db.politician.findMany({
          where: { slug: { in: slugs } },
          select: {
            slug: true,
            declarations: {
              select: {
                id: true,
                type: true,
                year: true,
                hatvpUrl: true,
                pdfUrl: true,
                unpublishedAt: true,
                updatedAt: true,
              },
            },
            hatvpPendingDeclarations: {
              select: { type: true, depositedAt: true, hatvpUrl: true, updatedAt: true },
            },
            mandates: { where: { isCurrent: true }, select: { type: true } },
          },
        });
  const bySlug = new Map(politicians.map((politician) => [politician.slug, politician]));

  let lastUpdatedAt: Date | null = null;
  const candidates = candidacies.map((candidate): CandidateDeclarationsRow => {
    const politician = candidate.politicianSlug ? bySlug.get(candidate.politicianSlug) : undefined;
    const pending = politician?.hatvpPendingDeclarations ?? [];
    for (const { updatedAt } of [...(politician?.declarations ?? []), ...pending]) {
      if (lastUpdatedAt === null || updatedAt > lastUpdatedAt) lastUpdatedAt = updatedAt;
    }
    return {
      candidacyId: candidate.id,
      name: candidate.candidateName,
      slug: candidate.politicianSlug,
      partyLabel: candidate.partyLabel,
      accentColor: candidate.accentColor,
      ...buildCandidateDeclarations(
        politician?.declarations ?? [],
        (politician?.mandates ?? []).map((mandate) => mandate.type),
        pending
      ),
    };
  });

  return { candidates, totals: summarizeCandidateDeclarations(candidates), lastUpdatedAt };
}

async function getPresidentialHatvpDeclarationsCached(
  electionId: string,
  electionSlug: string
): Promise<PresidentialHatvpDeclarations> {
  "use cache";
  cacheLife("synced");
  // "declarations" is purged by the HATVP sync; "politicians" follows a mandate change.
  cacheTag("declarations", "politicians", `election-candidacies:${electionId}`);
  return loadPresidentialHatvpDeclarations(electionSlug);
}

export async function getPresidentialHatvpDeclarations(
  electionSlug: string
): Promise<PresidentialHatvpDeclarations | null> {
  const election = await db.election.findUnique({
    where: { slug: electionSlug },
    select: { id: true },
  });
  if (election === null) return null;
  return getPresidentialHatvpDeclarationsCached(election.id, electionSlug);
}
