import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { toCSV, formatDateForCSV, createCSVResponse } from "@/lib/csv";
import { VOTING_RESULT_LABELS, CHAMBER_LABELS } from "@/config/labels";
import { parsePagination } from "@/lib/api/pagination";
import { Chamber as ChamberEnum, VotingResult as VotingResultEnum } from "@/generated/prisma";
import { pickEnumValue } from "@/lib/data/enum-guards";
import { SITE_URL } from "@/config/site";
import { withPublicRoute } from "@/lib/api/with-public-route";
import { withCache } from "@/lib/cache";
import { EXPORT_CACHE_TAGS, EXPORT_ROLLUP_TAG } from "@/lib/api/export-cache-tags";
import { SCRUTIN_RECENT_FIRST } from "@/lib/votes/scrutin-order";

export const dynamic = "force-dynamic";

/**
 * @openapi
 * /api/export/votes:
 *   get:
 *     summary: Export CSV des scrutins parlementaires
 *     description: >
 *       Retourne les scrutins de l'Assemblée nationale et du Sénat au format CSV, du plus
 *       récent au plus ancien, une ligne par scrutin : date, législature, chambre, nombre de
 *       voix pour, contre et abstentions, résultat, lien vers la source officielle et vers
 *       la page du scrutin sur Poligraph.
 *     tags: [Exports]
 *     parameters:
 *       - in: query
 *         name: chamber
 *         schema:
 *           type: string
 *           enum: [AN, SENAT]
 *       - in: query
 *         name: result
 *         schema:
 *           type: string
 *           enum: [ADOPTED, REJECTED]
 *       - in: query
 *         name: legislature
 *         schema:
 *           type: integer
 *         description: Numéro de législature
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 10000
 *           minimum: 1
 *           maximum: 50000
 *     responses:
 *       200:
 *         description: Fichier CSV UTF-8 avec BOM
 *         content:
 *           text/csv:
 *             schema:
 *               type: string
 *       400:
 *         description: Chambre, résultat ou législature invalide
 *       429:
 *         description: Plus de 5 requêtes par minute depuis la même adresse IP (20 pour l'adresse du fichier publié sur data.gouv.fr). L'en-tête Retry-After indique le délai en secondes.
 */
export const GET = withPublicRoute(async (request) => {
  const searchParams = request.nextUrl.searchParams;

  // Optional filters. An API client gets an explicit 400 rather than a
  // silently-ignored filter: a bad value used to reach Prisma and 500.
  const chamberParam = searchParams.get("chamber");
  const chamber = pickEnumValue(chamberParam, ChamberEnum);
  if (chamberParam && !chamber) {
    return NextResponse.json({ error: "Chambre invalide" }, { status: 400 });
  }

  const resultParam = searchParams.get("result");
  const result = pickEnumValue(resultParam, VotingResultEnum);
  if (resultParam && !result) {
    return NextResponse.json({ error: "Résultat de vote invalide" }, { status: 400 });
  }

  const legislatureParam = searchParams.get("legislature");
  const legislature = legislatureParam ? Number(legislatureParam) : undefined;
  if (legislatureParam && !Number.isInteger(legislature)) {
    return NextResponse.json({ error: "Législature invalide" }, { status: 400 });
  }

  const { limit } = parsePagination(searchParams, { defaultLimit: 10000, maxLimit: 50000 });

  // Build where clause
  const where: Record<string, unknown> = {};

  if (chamber) {
    where.chamber = chamber;
  }

  if (result) {
    where.result = result;
  }

  if (legislature !== undefined) {
    where.legislature = legislature;
  }

  // Fetch scrutins
  const scrutins = await db.scrutin.findMany({
    where,
    orderBy: SCRUTIN_RECENT_FIRST,
    take: limit,
  });

  // Transform to flat structure for CSV
  const data = scrutins.map((s) => ({
    id: s.id,
    externalId: s.externalId,
    slug: s.slug || "",
    title: s.title,
    votingDate: formatDateForCSV(s.votingDate),
    legislature: s.legislature,
    chamber: CHAMBER_LABELS[s.chamber] || s.chamber,
    votesFor: s.votesFor,
    votesAgainst: s.votesAgainst,
    votesAbstain: s.votesAbstain,
    totalVotes: s.votesFor + s.votesAgainst + s.votesAbstain,
    result: VOTING_RESULT_LABELS[s.result],
    sourceUrl: s.sourceUrl || "",
    pageUrl: `${SITE_URL}/parlement/votes/${s.slug || s.id}`,
  }));

  const columns = [
    { key: "id" as const, header: "ID" },
    { key: "externalId" as const, header: "ID Externe" },
    { key: "slug" as const, header: "Slug" },
    { key: "title" as const, header: "Titre" },
    { key: "votingDate" as const, header: "Date du Vote" },
    { key: "legislature" as const, header: "Legislature" },
    { key: "chamber" as const, header: "Chambre" },
    { key: "votesFor" as const, header: "Pour" },
    { key: "votesAgainst" as const, header: "Contre" },
    { key: "votesAbstain" as const, header: "Abstention" },
    { key: "totalVotes" as const, header: "Total Votants" },
    { key: "result" as const, header: "Resultat" },
    { key: "sourceUrl" as const, header: "Source URL" },
    { key: "pageUrl" as const, header: "Page URL" },
  ];

  const csv = toCSV(data, columns);
  const filename = `votes-${chamber ? chamber.toLowerCase() + "-" : ""}${new Date().toISOString().split("T")[0]}.csv`;

  // Cached 24h at the edge. Scrutins only change through the 04:00 daily sync,
  // not through admin writes, so tag purge will come from post-sync revalidation.
  return withCache(createCSVResponse(csv, filename), "export", [
    EXPORT_CACHE_TAGS.votes,
    EXPORT_ROLLUP_TAG,
  ]);
});
