import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma";
import { withCache } from "@/lib/cache";
import { withPublicRoute } from "@/lib/api/with-public-route";
import { parsePagination } from "@/lib/api/pagination";
import { getPublicFactCheckSqlWhere, getPublicPartySqlWhere } from "@/lib/api/public-contract";
import {
  getPoliticalFinancingBadgeSql,
  getProbityConvictionBadgeSql,
  getPublishedAffairSqlWhere,
} from "@/lib/affairs/public-filters";
import { orderByIds, searchPoliticianIdsByName } from "@/lib/search/politician-name";
import { detectSearchIntent } from "@/lib/search/intents";
import { normalizePartyQuery, partySlugsForAlias } from "@/lib/search/party-query";
import { resolveSearchShortcuts } from "@/lib/search/shortcuts";
import {
  lexicalMatch,
  parseSearchQuery,
  searchWithFallback,
  SEARCH_FIELDS,
  type MatchClause,
  type ParsedQuery,
} from "@/lib/search/engine";
import { normalizeDossierAlias } from "@/lib/legislation/alias";
import { DEPARTMENTS, getDepartmentName, getDepartmentSlug } from "@/config/departments";

const MAX_LIMIT = 8;
/** Department matches are few and come first in Territoires: two leave room for the communes. */
const MAX_DEPARTEMENTS = 2;
const POSTAL_CODE = /^\d{5}$/;

function foldName(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Departments whose code equals the query ("2A", "75") or whose name starts with it. No DB. */
function matchDepartements(query: string, limit: number) {
  const code = query.trim().toUpperCase();
  const folded = foldName(query);
  if (!folded) return [];
  return Object.entries(DEPARTMENTS)
    .filter(([c, d]) => c === code || foldName(d.name).startsWith(folded))
    .slice(0, Math.min(limit, MAX_DEPARTEMENTS))
    .map(([c, d]) => ({ code: c, name: d.name, slug: getDepartmentSlug(d.name) }));
}

// Raw result types from $queryRaw
interface RawPolitician {
  id: string;
  slug: string;
  fullName: string;
  photoUrl: string | null;
  blobPhotoUrl: string | null;
  partyShortName: string | null;
  partyColor: string | null;
  mandateType: string | null;
  hasProbityConviction: boolean;
  hasPoliticalFinancingConviction: boolean;
}

interface RawParty {
  slug: string;
  name: string;
  shortName: string;
  color: string | null;
  memberCount: bigint;
  exactMatch: boolean;
}

interface RawAffair {
  slug: string;
  title: string;
  status: string;
  involvement: string;
  politicianName: string;
  politicianSlug: string;
}

interface RawScrutin {
  id: string;
  slug: string | null;
  title: string;
  votingDate: Date;
  chamber: string;
}

interface RawFactCheck {
  slug: string | null;
  title: string;
  source: string;
  verdictRating: string;
  publishedAt: Date;
  politicianName: string | null;
}

interface RawDossier {
  slug: string;
  title: string;
  shortTitle: string | null;
  status: string;
  filingDate: Date | null;
  aliasLabel: string | null;
}

interface RawCommune {
  id: string;
  name: string;
  departmentCode: string;
  population: number | null;
}

async function searchParties(
  parsed: ParsedQuery | null,
  run: (clause: MatchClause) => Promise<RawParty[]>
): Promise<RawParty[]> {
  if (!parsed) return [];
  const { rows } = await searchWithFallback(SEARCH_FIELDS.partyName, parsed, run);
  return rows;
}

/** A postal code finds the communes it serves, several of them in rural areas. */
async function searchCommunes(
  parsed: ParsedQuery | null,
  postalCode: string | null,
  limit: number
): Promise<RawCommune[]> {
  if (postalCode) {
    return db.$queryRaw<RawCommune[]>(Prisma.sql`
      SELECT c."id", c."name", c."departmentCode", c."population"
      FROM "Commune" c
      WHERE ${postalCode} = ANY(c."postalCodes")
      ORDER BY c."population" DESC NULLS LAST
      LIMIT ${limit}
    `);
  }
  if (!parsed) return [];
  const { rows } = await searchWithFallback(SEARCH_FIELDS.communeName, parsed, ({ where, order }) =>
    db.$queryRaw<RawCommune[]>(Prisma.sql`
        SELECT c."id", c."name", c."departmentCode", c."population"
        FROM "Commune" c
        WHERE ${where}
        ORDER BY ${order}, c."population" DESC NULLS LAST
        LIMIT ${limit}
      `)
  );
  return rows;
}

export const GET = withPublicRoute(async (request) => {
  const query = request.nextUrl.searchParams.get("q") || "";
  const { limit } = parsePagination(request.nextUrl.searchParams, {
    defaultLimit: MAX_LIMIT,
    maxLimit: MAX_LIMIT,
  });

  if (query.length < 2) {
    return NextResponse.json({
      politicians: [],
      politicianMatch: "exact",
      partyQuery: false,
      shortcuts: [],
      parties: [],
      affairs: [],
      scrutins: [],
      factchecks: [],
      dossiers: [],
      communes: [],
      departements: [],
    });
  }

  const normalizedQuery = normalizeDossierAlias(query);
  let postalCode: string | null = null;
  if (POSTAL_CODE.test(query.trim())) postalCode = query.trim();

  // « programme bardella » cherche aussi la personne : les résultats montrent Jordan Bardella.
  const intent = detectSearchIntent(query);
  let peopleQuery = query;
  if (intent?.kind === "programme") peopleQuery = intent.name;
  const partyQuery = normalizePartyQuery(query);
  const aliasSlugs = partySlugsForAlias(query);
  let aliasClause = Prisma.sql`false`;
  if (aliasSlugs.length > 0) aliasClause = Prisma.sql`p."slug" IN (${Prisma.join(aliasSlugs)})`;

  // Same normalization and index-backed matching for every family (lib/search/engine).
  // Titles keep the lexical pass only: a typo-tolerant pass on long titles brings noise into
  // the palette and an extra query per keystroke. Names (parties, communes) get both passes.
  const titleQuery = parseSearchQuery(query, "text");
  const partyText = parseSearchQuery(partyQuery, "name");
  const communeText = parseSearchQuery(query, "name");
  const titleMatch = (field: keyof typeof SEARCH_FIELDS, parsed: ParsedQuery | null) => {
    if (!parsed) return null;
    return lexicalMatch(SEARCH_FIELDS[field], parsed);
  };
  const affairMatch = titleMatch("affairTitle", titleQuery);
  const scrutinMatch = titleMatch("scrutinTitle", titleQuery);
  const factCheckMatch = titleMatch("factCheckTitle", titleQuery);
  const dossierMatch = titleMatch("dossierTitle", titleQuery);
  // A literal constant would be read as a select-list position ("ORDER BY 0"): no rank, no key.
  let dossierOrder = Prisma.empty;
  if (dossierMatch) dossierOrder = Prisma.sql`${dossierMatch.rank} DESC,`;

  const [politicianSearch, parties, affairs, scrutins, factchecks, dossiers, communes, shortcuts] =
    await Promise.all([
      // Politicians: shared name search (accents, word order, typos), then hydration in order.
      searchPoliticianIdsByName(peopleQuery, { limit }).then(async ({ ids, matchKind }) => {
        if (ids.length === 0) return { rows: [] as RawPolitician[], matchKind };
        const rows = await db.$queryRaw<RawPolitician[]>(Prisma.sql`
          SELECT p."id", p."slug", p."fullName", p."photoUrl", p."blobPhotoUrl",
                 party."shortName" AS "partyShortName",
                 party."color" AS "partyColor",
                 (SELECT m."type" FROM "Mandate" m
                  WHERE m."politicianId" = p."id" AND m."isCurrent" = true
                  LIMIT 1) AS "mandateType",
                 EXISTS (SELECT 1 FROM "Affair" a
                         WHERE a."politicianId" = p."id" AND ${getProbityConvictionBadgeSql()})
                   AS "hasProbityConviction",
                 EXISTS (SELECT 1 FROM "Affair" a
                         WHERE a."politicianId" = p."id" AND ${getPoliticalFinancingBadgeSql()})
                   AS "hasPoliticalFinancingConviction"
          FROM "Politician" p
          LEFT JOIN "Party" party ON party."id" = p."currentPartyId"
          WHERE p."id" IN (${Prisma.join(ids)})
            AND p."publicationStatus" = 'PUBLISHED'
        `);
        return { rows: orderByIds(rows, ids), matchKind };
      }),

      // Parties: every word in the name or sigle (shared engine, typo pass when nothing matches),
      // or a usual name (config/party-search-aliases) equal to the query. Exact matches first,
      // then the largest parties; public member count only.
      searchParties(partyText, ({ where, order }) =>
        db.$queryRaw<RawParty[]>(Prisma.sql`
          SELECT p."slug", p."name", p."shortName", p."color",
                 (SELECT COUNT(*) FROM "Politician" pol
                  WHERE pol."currentPartyId" = p."id"
                    AND pol."publicationStatus" = 'PUBLISHED')::bigint AS "memberCount",
                 (public.search_name_normalize(p."shortName") = ${partyQuery}
                   OR public.search_name_normalize(p."name") = ${partyQuery}
                   OR ${aliasClause}) AS "exactMatch"
          FROM "Party" p
          WHERE ${getPublicPartySqlWhere()}
            AND (${where} OR ${aliasClause})
          ORDER BY "exactMatch" DESC, ${order}, "memberCount" DESC, p."name" ASC
          LIMIT ${limit}
        `)
      ),

      // Affairs: public affairs tied to public politicians only, matched on the title or the
      // person's name, so « fillon » finds the affair.
      affairMatch
        ? db.$queryRaw<RawAffair[]>(Prisma.sql`
            SELECT a."slug", a."title", a."status", a."involvement",
                   pol."fullName" AS "politicianName",
                   pol."slug" AS "politicianSlug"
            FROM "Affair" a
            JOIN "Politician" pol ON pol."id" = a."politicianId"
            WHERE ${getPublishedAffairSqlWhere()}
              AND pol."publicationStatus" = 'PUBLISHED'
              AND ${affairMatch.where}
            ORDER BY ${affairMatch.rank} DESC, a."createdAt" DESC
            LIMIT ${limit}
          `)
        : Promise.resolve([] as RawAffair[]),

      // Scrutins: every word in the title, most recent first at equal rank.
      scrutinMatch
        ? db.$queryRaw<RawScrutin[]>(Prisma.sql`
            SELECT s."id", s."slug", s."title", s."votingDate", s."chamber"
            FROM "Scrutin" s
            WHERE ${scrutinMatch.where}
            ORDER BY ${scrutinMatch.rank} DESC, s."votingDate" DESC, s."sequence" DESC
            LIMIT ${limit}
          `)
        : Promise.resolve([] as RawScrutin[]),

      // Fact-checks: shared engine on the title, composed with the canonical public
      // publication + allow-list predicate.
      factCheckMatch
        ? db.$queryRaw<RawFactCheck[]>(Prisma.sql`
        SELECT fc."slug", fc."title", fc."source", fc."verdictRating", fc."publishedAt",
               (SELECT p."fullName"
                FROM "FactCheckMention" m
                JOIN "Politician" p ON p."id" = m."politicianId"
                WHERE m."factCheckId" = fc."id"
                  AND p."publicationStatus" = 'PUBLISHED'
                LIMIT 1) AS "politicianName"
        FROM "FactCheck" fc
        WHERE ${getPublicFactCheckSqlWhere()}
          AND ${factCheckMatch.where}
        ORDER BY ${factCheckMatch.rank} DESC, fc."publishedAt" DESC
        LIMIT ${limit}
      `)
        : Promise.resolve([] as RawFactCheck[]),

      // Aliases are public only after editorial publication. Keep the legal
      // title and the alias in the result so the UI can explain the match.
      db.$queryRaw<RawDossier[]>(Prisma.sql`
        SELECT d."slug", d."title", d."shortTitle", d."status", d."filingDate",
               (SELECT a."label" FROM "LegislativeDossierAlias" a
                WHERE a."dossierId" = d."id" AND a."status" = 'PUBLISHED'
                  AND a."normalizedLabel" = ${normalizedQuery}
                ORDER BY a."isPreferred" DESC, a."label" ASC LIMIT 1) AS "aliasLabel"
        FROM "LegislativeDossier" d
        WHERE ${dossierMatch?.where ?? Prisma.sql`false`}
           OR EXISTS (SELECT 1 FROM "LegislativeDossierAlias" a
                     WHERE a."dossierId" = d."id" AND a."status" = 'PUBLISHED'
                       AND a."normalizedLabel" = ${normalizedQuery})
        ORDER BY ${dossierOrder} d."filingDate" DESC NULLS LAST
        LIMIT ${limit}
      `),

      // Communes: name starting with the query first, then the most populated; typo pass
      // ("marseile") when nothing matches. A postal code is matched on its own.
      searchCommunes(communeText, postalCode, limit),

      // Shortcuts: no database read unless the query reads as an intent.
      resolveSearchShortcuts(query, intent),
    ]);

  return withCache(
    NextResponse.json({
      politicians: politicianSearch.rows.map((p) => ({
        id: p.id,
        slug: p.slug,
        fullName: p.fullName,
        photoUrl: p.photoUrl,
        blobPhotoUrl: p.blobPhotoUrl,
        party: p.partyShortName,
        partyColor: p.partyColor,
        mandate: p.mandateType,
        hasProbityConviction: p.hasProbityConviction,
        hasPoliticalFinancingConviction: p.hasPoliticalFinancingConviction,
      })),
      politicianMatch: politicianSearch.matchKind,
      // The query names a party (sigle or usual name): the palette shows parties first.
      partyQuery: parties.some((p) => p.exactMatch),
      shortcuts,
      parties: parties.map((p) => ({
        slug: p.slug,
        name: p.name,
        shortName: p.shortName,
        color: p.color,
        memberCount: Number(p.memberCount),
      })),
      affairs: affairs.map((a) => ({
        slug: a.slug,
        title: a.title,
        status: a.status,
        involvement: a.involvement,
        politicianName: a.politicianName,
        politicianSlug: a.politicianSlug,
      })),
      scrutins: scrutins.map((s) => ({
        slug: s.slug,
        id: s.id,
        title: s.title,
        votingDate: s.votingDate.toISOString(),
        chamber: s.chamber,
      })),
      factchecks: factchecks.map((fc) => ({
        slug: fc.slug,
        title: fc.title,
        source: fc.source,
        verdictRating: fc.verdictRating,
        publishedAt: fc.publishedAt.toISOString(),
        politicianName: fc.politicianName,
      })),
      dossiers: dossiers.map((d) => ({
        slug: d.slug,
        title: d.title,
        shortTitle: d.shortTitle,
        aliasLabel: d.aliasLabel,
        status: d.status,
        filingDate: d.filingDate?.toISOString() || null,
      })),
      communes: communes.map((c) => ({
        id: c.id,
        name: c.name,
        departmentName: getDepartmentName(c.departmentCode) ?? c.departmentCode,
        population: c.population,
      })),
      departements: matchDepartements(query, limit),
    }),
    // Free-text results must reflect editorial publication changes immediately. A cached empty
    // response otherwise keeps a newly published person invisible until the CDN entry expires.
    "none"
  );
});
