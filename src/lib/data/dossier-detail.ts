import { cache } from "react";
import { db } from "@/lib/db";
import type { MandateType } from "@/generated/prisma";
import { getDossierAliasMatches } from "@/lib/data/dossier-aliases";
import { SCRUTIN_RECENT_FIRST } from "@/lib/votes/scrutin-order";

/**
 * Slugs of the dossier pages prebuilt at build time, the most recently filed first; the others
 * render on their first request. `LegislativeDossier.slug` is nullable and Next rejects
 * `{ slug: null }`, which fails the whole build: a slugless dossier never reaches the list.
 */
export async function getPrebuiltDossierSlugs(): Promise<string[]> {
  const dossiers = await db.legislativeDossier.findMany({
    where: { slug: { not: null } },
    select: { slug: true },
    orderBy: { filingDate: "desc" },
    take: 50,
  });
  return dossiers.flatMap((d) => (d.slug ? [d.slug] : []));
}

const includeOptions = {
  authors: {
    select: {
      role: true,
      chamber: true,
      commission: true,
      politician: {
        select: {
          slug: true,
          fullName: true,
          photoUrl: true,
          blobPhotoUrl: true,
          civility: true,
          currentParty: { select: { shortName: true, color: true } },
          mandates: {
            where: {
              type: { in: ["DEPUTE", "SENATEUR"] as MandateType[] },
              parliamentaryData: { isNot: null },
            },
            orderBy: { startDate: "desc" as const },
            take: 1,
            select: {
              parliamentaryData: {
                select: {
                  parliamentaryGroup: {
                    select: { code: true, name: true, shortName: true, color: true },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
  scrutins: {
    select: {
      slug: true,
      title: true,
      votingDate: true,
      result: true,
      votesFor: true,
      votesAgainst: true,
      votesAbstain: true,
      type: true,
      chamber: true,
    },
    orderBy: SCRUTIN_RECENT_FIRST,
  },
  aliases: {
    where: { status: "PUBLISHED" },
    orderBy: { label: "asc" },
    select: { label: true, isPreferred: true, sources: true },
  },
} as const;

/**
 * Get dossier with redirect support for legacy URLs
 * Returns { dossier, redirect } where redirect is the slug to redirect to
 */
export const getDossierWithRedirect = cache(async function getDossierWithRedirect(
  slugOrId: string
) {
  // 1. Try by slug first (canonical URL - most common case)
  let dossier = await db.legislativeDossier.findUnique({
    where: { slug: slugOrId },
    include: includeOptions,
  });
  if (dossier) {
    return { dossier, redirect: null };
  }

  // 1b. Ancien slug (le slug a été recalculé) : 301 vers le slug courant pour garder le SEO
  dossier = await db.legislativeDossier.findFirst({
    where: { previousSlugs: { has: slugOrId } },
    include: includeOptions,
  });
  if (dossier) {
    return { dossier, redirect: dossier.slug };
  }

  // 2. Try by internal ID (CUID) - legacy URL
  dossier = await db.legislativeDossier.findUnique({
    where: { id: slugOrId },
    include: includeOptions,
  });
  if (dossier) {
    return { dossier, redirect: dossier.slug };
  }

  // 3. Try by externalId (e.g., DLR5L17N12345) - legacy URL
  dossier = await db.legislativeDossier.findUnique({
    where: { externalId: slugOrId },
    include: includeOptions,
  });
  if (dossier) {
    return { dossier, redirect: dossier.slug };
  }

  // 4. Try by exact number (e.g., "PPL 3196") - legacy URL
  dossier = await db.legislativeDossier.findFirst({
    where: { number: slugOrId },
    include: includeOptions,
  });
  if (dossier) {
    return { dossier, redirect: dossier.slug };
  }

  // 5. Try by partial number match (e.g., "3196" matches "PPL 3196") - legacy URL
  // This handles cases where the chatbot extracts just the numeric part
  if (/^\d+$/.test(slugOrId)) {
    dossier = await db.legislativeDossier.findFirst({
      where: {
        number: { endsWith: slugOrId },
      },
      include: includeOptions,
    });
    if (dossier) {
      return { dossier, redirect: dossier.slug };
    }
  }

  // Public aliases are lookup keys only. The dossier remains the sole
  // canonical URL, so crawlers and users converge on one page.
  const matches = await getDossierAliasMatches(slugOrId);
  if (matches.length > 1) return { dossier: null, redirect: null, matches };
  if (matches.length === 1) {
    const aliasedDossier = await db.legislativeDossier.findUnique({
      where: { id: matches[0]!.id },
      include: includeOptions,
    });
    if (aliasedDossier) return { dossier: aliasedDossier, redirect: aliasedDossier.slug };
  }

  return { dossier: null, redirect: null };
});
