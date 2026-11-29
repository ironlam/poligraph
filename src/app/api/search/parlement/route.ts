import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma";
import { withCache } from "@/lib/cache";
import { withPublicRoute } from "@/lib/api/with-public-route";
import { CURRENT_LEGISLATURE } from "@/config/scrutin-importance";
import { lexicalMatch, parseSearchQuery, SEARCH_FIELDS } from "@/lib/search/engine";
import { orderByIds, searchPoliticianIdsByName } from "@/lib/search/politician-name";

/** Suggestions per family: the box lists four families, so a few of each keep it readable. */
const PER_FAMILY = 4;

/**
 * @openapi
 * /api/search/parlement:
 *   get:
 *     summary: Suggestions de la recherche du Parlement
 *     description: Parlementaires en exercice, groupes de la législature en cours, scrutins et dossiers législatifs correspondant à la saisie (4 résultats maximum par famille, accents ignorés).
 *     tags: [Recherche]
 *     parameters:
 *       - in: query
 *         name: q
 *         required: true
 *         schema:
 *           type: string
 *           minLength: 2
 *         example: "retraites"
 *     responses:
 *       200:
 *         description: Suggestions groupées par famille
 */
export const GET = withPublicRoute(async (request) => {
  const query = (request.nextUrl.searchParams.get("q") || "").trim().slice(0, 100);
  // Shared engine (lib/search/engine): same accents, word order and typo rules as the global
  // search, restricted to the Parliament: sitting members, current groups, scrutins, dossiers.
  const titleQuery = parseSearchQuery(query, "text");
  const groupQuery = parseSearchQuery(query, "name");

  if (!titleQuery || !groupQuery) {
    return NextResponse.json({ parlementaires: [], groupes: [], scrutins: [], dossiers: [] });
  }

  const scrutinMatch = lexicalMatch(SEARCH_FIELDS.scrutinTitle, titleQuery);
  const dossierMatch = lexicalMatch(SEARCH_FIELDS.dossierTitle, titleQuery);
  const groupMatch = lexicalMatch(SEARCH_FIELDS.groupName, groupQuery);

  const [parlementaires, groupes, scrutins, dossiers] = await Promise.all([
    // Sitting deputies and senators only: their votes page is where the suggestion leads.
    searchPoliticianIdsByName(query, {
      limit: PER_FAMILY,
      currentMandateTypes: ["DEPUTE", "SENATEUR"],
    }).then(async ({ ids }) => {
      if (ids.length === 0) return [];
      const rows = await db.$queryRaw<
        { id: string; slug: string; fullName: string; type: string }[]
      >(
        Prisma.sql`
          SELECT p."id", p."slug", p."fullName", m."type"
          FROM "Politician" p
          JOIN LATERAL (
            SELECT m."type" FROM "Mandate" m
            WHERE m."politicianId" = p."id" AND m."isCurrent" = true
              AND m."type" IN ('DEPUTE', 'SENATEUR')
            LIMIT 1
          ) m ON true
          WHERE p."id" IN (${Prisma.join(ids)})
        `
      );
      return orderByIds(rows, ids);
    }),
    // Same perimeter as the groups listing: current legislature, or no legislature (Senate).
    db.$queryRaw<{ slug: string; name: string; code: string; chamber: string }[]>(Prisma.sql`
      SELECT g."slug", g."name", COALESCE(g."shortName", g."code") AS "code", g."chamber"
      FROM "ParliamentaryGroup" g
      WHERE g."slug" IS NOT NULL
        AND (g."legislature" = ${CURRENT_LEGISLATURE} OR g."legislature" IS NULL)
        AND ${groupMatch.where}
      ORDER BY ${groupMatch.rank} DESC, g."chamber" ASC, g."name" ASC
      LIMIT ${PER_FAMILY}
    `),
    db.$queryRaw<{ id: string; slug: string | null; title: string; votingDate: Date }[]>(
      Prisma.sql`
        SELECT s."id", s."slug", s."title", s."votingDate"
        FROM "Scrutin" s
        WHERE ${scrutinMatch.where}
        ORDER BY ${scrutinMatch.rank} DESC, s."votingDate" DESC, s."sequence" DESC
        LIMIT ${PER_FAMILY}
      `
    ),
    db.$queryRaw<{ slug: string; title: string; shortTitle: string | null }[]>(Prisma.sql`
      SELECT d."slug", d."title", d."shortTitle"
      FROM "LegislativeDossier" d
      WHERE d."slug" IS NOT NULL
        AND ${dossierMatch.where}
      ORDER BY ${dossierMatch.rank} DESC, d."filingDate" DESC NULLS LAST
      LIMIT ${PER_FAMILY}
    `),
  ]);

  return withCache(
    NextResponse.json({
      parlementaires: parlementaires.map((p) => ({
        slug: p.slug,
        fullName: p.fullName,
        role: p.type === "SENATEUR" ? "Sénateur" : "Député",
      })),
      groupes,
      scrutins: scrutins.map((s) => ({
        slug: s.slug ?? s.id,
        title: s.title,
        votingDate: s.votingDate.toISOString(),
      })),
      dossiers: dossiers.map((d) => ({ slug: d.slug, title: d.shortTitle || d.title })),
    }),
    // Same as the global search: free-text results must follow publication changes at once.
    "none"
  );
});
