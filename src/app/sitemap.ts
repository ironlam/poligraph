import { dossierContentDate } from "@/lib/seo/dossier-content-date";
import { countProcedureStages, isIndexableDossier } from "@/lib/seo/dossier-robots";
import { getDossierIdsWithProgrammes } from "@/lib/data/dossier-programmes";
import * as Sentry from "@sentry/nextjs";
import { MetadataRoute } from "next";
import { cacheTag, cacheLife } from "next/cache";
import { connection } from "next/server";
import { Prisma } from "@/generated/prisma";
import { SITEMAP_SHARD_IDS, SITEMAP_SHARD_TAGS, type SitemapShardId } from "@/lib/seo/sitemap-tags";
import { db } from "@/lib/db";
import { PUBLIC_DEBT } from "@/config/finances-publiques";
import { BUDGET_YEAR } from "@/lib/budget/textes";
import { getBudgetData, latestBudgetDecisionDate } from "@/lib/data/budget";
import { getAffairContentDates } from "@/lib/affairs/content-dates";
import { PUBLIC_EVENT_WHERE } from "@/lib/affairs/events/public";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { getPublishedAffairSqlWhere, getPublishedAffairWhere } from "@/lib/affairs/public-filters";
import { DEPARTMENTS, getDepartmentSlug } from "@/config/departments";
import { getAllLegacyThemeSlugs } from "@/lib/theme-utils";
import { SITE_URL } from "@/config/site";
import { PRESS_SPACE_UPDATED_AT } from "@/config/press-space";
import { ROUTES, STATS_SECTIONS, STATS_TABS } from "@/config/routes";
import { CURRENT_LEGISLATURE } from "@/config/scrutin-importance";
import { getPublishedChangelog } from "@/lib/data/changelog";
import { getVoteArchiveMonths } from "@/lib/data/vote-archives";
import { voteArchiveMonthPath } from "@/lib/votes/vote-archive";
import { getWeekStart, getISOWeekString } from "@/lib/data/recap";
import { loadThemesIndex } from "@/lib/data/themes-index";
import { isFicheCandidatPublishable, isHubPublishable } from "@/config/publication-gates";
import { PRESIDENTIELLE_2027_SLUG } from "@/lib/presidentielle/themes";
import { BROADER_THEME_PAIRS } from "@/lib/presidentielle/parliament-bridge";
import {
  PUBLIC_PRESIDENTIAL_FICHE_WHERE,
  PUBLIC_PRESIDENTIAL_MEASURE_WHERE,
} from "@/lib/presidentielle/publication";
import { getPublicPresidentialCandidates } from "@/lib/data/presidential-candidates-public";
import { getPublicMeasureStatsByCandidacy } from "@/lib/data/measures";
import { loadPresidentialReaderGuideIndex } from "@/lib/data/presidential-reader-guides";
import { getPresidentialAffairs } from "@/lib/data/presidentielle-affaires";
import { loadPresidentialDeclaredAmounts } from "@/lib/data/presidential-declared-amounts";
import { PRESIDENTIAL_DECLARED_AMOUNTS_PATH } from "@/lib/presidentielle/declared-amounts";
import { loadPresidentialHatvpDeclarations } from "@/lib/data/presidential-hatvp-declarations";
import { PRESIDENTIAL_HATVP_DECLARATIONS_PATH } from "@/lib/presidentielle/hatvp-declarations";
import { getPartySpeakingTime, getPresidentialSpeakingTime } from "@/lib/data/speaking-time";
import { hasPresidentialSpeakingTime } from "@/lib/speaking-time/aggregate";
import { getSlappStats } from "@/lib/data/slapp";
import {
  PARTY_SPEAKING_TIME_PATH,
  PRESIDENTIAL_SPEAKING_TIME_PATH,
  SPEAKING_TIME_METHOD_PATH,
} from "@/config/speaking-time";
import { indexableLegislatureNumbers } from "@/lib/seo/legislature-robots";
import { isIndexableAffairCase } from "@/lib/seo/affair-case-robots";
import {
  presidentialReaderGuidePath,
  presidentialReaderGuidesPath,
} from "@/lib/presidentielle/reader-guide-paths";
import {
  SIGNIFICANT_MANDATE_TYPES,
  MAIRE_MIN_COMMUNE_POPULATION,
  MIN_BIOGRAPHY_LENGTH,
} from "@/lib/seo/politician-robots";
import { getConfirmedMentionSqlWhere } from "@/lib/factchecks/mention-review";
import {
  isIndexableTerritoireBudget,
  TERRITOIRE_COMMUNE_MIN_POPULATION,
} from "@/lib/seo/territoire-robots";
import { getEchellesComptesPubliees } from "@/lib/data/territoire-comptes";
import { CANTON_ELECTION_SLUG } from "@/lib/data/territoire-canton";
import { parrainagesSitemapEntries } from "@/lib/seo/parrainages-robots";
import { PARRAINAGES_ELECTIONS } from "@/config/parrainages";
import { getParrainagesTableauDeBord } from "@/lib/data/parrainages";
import {
  PUBLIC_PARTY_WHERE,
  PUBLIC_POLITICIAN_PUBLICATION_STATUS,
  PUBLIC_POLITICIAN_WHERE,
  getPublicFactCheckSqlWhere,
} from "@/lib/api/public-contract";
import {
  FACTCHECK_POLITICIAN_MIN_CLAIMS,
  FACTCHECK_RECORD_MIN_TOTAL,
} from "@/lib/seo/factcheck-robots";
import { PARTICIPATION_POSITIONS } from "@/lib/data/factcheck-context";
import { SCRUTIN_THEMES } from "@/config/scrutin-themes";
import { REGIONS } from "@/config/regions";
import { CONSEIL_PAGE_MIN_POPULATION } from "@/config/conseil-municipal";
import { REPERE_METHODES, repereMethodePath } from "@/config/territoire-methodes";
import {
  TERRITOIRES_DONNEES_PATH,
  TERRITOIRES_METHODE_RAPPORTS_CRC_PATH,
  TERRITOIRES_PATH,
  territoireCantonPath,
  territoireCommunePath,
  territoireCommuneConseilPath,
  territoireCommuneElectionsPath,
  territoireIntercommunalitePath,
  territoireRegionPath,
  territoireDepartementPath,
  territoireDepartementBudgetPath,
  territoireRegionBudgetPath,
  TERRITOIRES_DEPARTEMENTS_PATH,
} from "@/lib/territoires/paths";

export async function generateSitemaps() {
  return SITEMAP_SHARD_IDS.map((id) => ({ id }));
}

// Each entry calls its builder when the request arrives, never at module load. The builders are
// `"use cache"` functions: the compiler turns them into variables, which are not hoisted like
// function declarations. A table holding `buildX` itself read them before their initialisation,
// got `undefined` for every shard, and every sitemap shipped empty (2026-11-22, all seven shards).
// Vitest does not apply that transform, so only the guard on this source catches it.
const SHARD_BUILDERS: Record<SitemapShardId, () => Promise<MetadataRoute.Sitemap>> = {
  0: () => buildStaticAndPoliticiansSitemap(),
  1: () => buildAffairsPartiesElectionsDepartmentsSitemap(),
  2: () => buildDossiersSitemap(),
  3: () => buildScrutinsSitemap(),
  4: () => buildCommunesSitemap(),
  5: () => buildTerritoiresSitemap(),
  6: () => buildFactChecksSitemap(),
};

export default async function sitemap(props: {
  id: Promise<string>;
}): Promise<MetadataRoute.Sitemap> {
  // Render the envelope per request. Measured in production: the shards were
  // served as static artefacts (`accept-ranges: bytes`, no `x-nextjs-prerender`,
  // query string ignored in the cache key), so tag invalidation never reached
  // them and a depublished affair stayed announced — as did the absence of a
  // newly published one. The data itself stays cached and tagged in the
  // builders below, so this costs a serialisation, not a query (#572).
  await connection();

  const id = Number(await props.id);
  const build = (SITEMAP_SHARD_IDS as readonly number[]).includes(id)
    ? SHARD_BUILDERS[id as SitemapShardId]
    : null;
  return build ? build() : [];
}

// Sitemap 0: Static pages + rich PUBLISHED politicians (priority 0.8-1.0).
// Bare profiles (RNE-imported mayors: no significant mandate, no affair, no
// fact-check, no declaration, no bio) are excluded to fight index bloat
// (issue #385). This SQL mirrors isIndexablePolitician() from
// src/lib/seo/politician-robots.ts — keep both in sync.
async function buildStaticAndPoliticiansSitemap(): Promise<MetadataRoute.Sitemap> {
  "use cache";
  cacheTag(...SITEMAP_SHARD_TAGS[0]);
  cacheLife("synced");

  const budgetData = await getBudgetData(BUDGET_YEAR);
  const latestChangelogDay = (await getPublishedChangelog())[0]?.date;
  const changelogLastmod = latestChangelogDay
    ? new Date(`${latestChangelogDay}T00:00:00Z`)
    : undefined;

  // lastmod is the last change of the public content, with the profile page's own fallback
  // (`StoredPoliticianProfile.lastModified`): `Politician.updatedAt` moves on every sync.
  const politicians = await db.$queryRaw<Array<{ slug: string; lastModified: Date }>>(Prisma.sql`
    SELECT p."slug", COALESCE(s."contentUpdatedAt", p."updatedAt") AS "lastModified"
    FROM "Politician" p
    LEFT JOIN "PoliticianProfileSnapshot" s ON s."politicianId" = p."id"
    WHERE p."publicationStatus" = 'PUBLISHED'
      AND (
        EXISTS (
          SELECT 1 FROM "Mandate" m
          WHERE m."politicianId" = p."id"
            AND m."type"::text IN (${Prisma.join([...SIGNIFICANT_MANDATE_TYPES])})
        )
        OR EXISTS (
          -- LEFT JOINs: a MAIRE mandate without commune link (or without
          -- population) is fail-open, like isIndexablePolitician().
          SELECT 1 FROM "Mandate" m
          LEFT JOIN "MandateLocal" ml ON ml."mandateId" = m."id"
          LEFT JOIN "Commune" c ON c."id" = ml."communeId"
          WHERE m."politicianId" = p."id"
            AND m."type" = 'MAIRE'
            AND (c."population" IS NULL OR c."population" >= ${MAIRE_MIN_COMMUNE_POPULATION})
        )
        OR EXISTS (
          SELECT 1 FROM "Affair" a
          WHERE a."politicianId" = p."id" AND ${getPublishedAffairSqlWhere()}
        )
        OR EXISTS (
          -- Same filter as the profile's count: a public fact-check, and a mention matched on a
          -- full name or validated in the admin (src/lib/factchecks/mention-review.ts).
          SELECT 1 FROM "FactCheckMention" f
          JOIN "FactCheck" fc ON fc."id" = f."factCheckId"
          WHERE f."politicianId" = p."id"
            AND ${getPublicFactCheckSqlWhere("fc")}
            AND ${getConfirmedMentionSqlWhere("f")}
        )
        OR EXISTS (
          SELECT 1 FROM "Declaration" d WHERE d."politicianId" = p."id"
        )
        OR (p."biography" IS NOT NULL
            AND length(btrim(p."biography", E' \t\n\r')) >= ${MIN_BIOGRAPHY_LENGTH})
      )
    ORDER BY "lastModified" DESC
  `);

  const staticPages: MetadataRoute.Sitemap = [
    {
      url: SITE_URL,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${SITE_URL}/politiques`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/partis`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/affaires`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/parlement`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}${ROUTES.assembleeNationale}`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}${ROUTES.senat}`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}${ROUTES.glossaire}`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: `${SITE_URL}${ROUTES.budgetEtDette}`,
      // When the content last changed, not when this shard was built: the latest structuring
      // vote, else the release date of the debt figure the page shows.
      lastModified:
        latestBudgetDecisionDate(budgetData) ??
        new Date(`${PUBLIC_DEBT.source.publishedOn}T12:00:00Z`),
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${SITE_URL}${ROUTES.parcoursLegislatif}`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${SITE_URL}/parlement/dossiers`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.8,
    },
    // Bare listing only: AGENTS.md §5 names it indexable, while its facets are noindex,follow
    // and crawl-blocked in robots.ts. The group detail pages are in shard 2.
    {
      url: `${SITE_URL}/parlement/votes`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/parlement/groupes`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${SITE_URL}/parlement/assemblee/legislatures`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.7,
    },
    ...indexableLegislatureNumbers().map((n) => ({
      url: `${SITE_URL}/parlement/assemblee/legislatures/${n}`,
      lastModified: new Date(),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    {
      url: `${SITE_URL}/mon-depute`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}${TERRITOIRES_DEPARTEMENTS_PATH}`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/statistiques`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.8,
    },
    // « parole » is listed below, from the first monthly file, like its page's robots rule.
    ...STATS_TABS.filter((section) => section !== "judiciaire" && section !== "parole").map(
      (section) => ({
        url: `${SITE_URL}${STATS_SECTIONS[section].path}`,
        lastModified: new Date(),
        changeFrequency: "weekly" as const,
        priority: 0.7,
      })
    ),
    {
      url: `${SITE_URL}/elections`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/factchecks`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/presse`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/carte`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/declarations-et-patrimoine`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/comparer`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/institutions`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/institutions/assemblee-nationale`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/sources`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/methodologie`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/charte`,
      lastModified: new Date(),
      changeFrequency: "yearly",
      priority: 0.6,
    },
    {
      url: `${SITE_URL}/changelog`,
      lastModified: changelogLastmod,
      changeFrequency: "weekly",
      priority: 0.4,
    },
    // Rich, self-canonical methodology supporting every presidential measure page. It is stable
    // public content, not a utility view, so it belongs in the index and in the sitemap together.
    {
      url: `${SITE_URL}/methodologie/mesures-presidentielle-2027`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/methodologie/sources-medias`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: `${SITE_URL}/methodologie/decisions-territoires`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: `${SITE_URL}${ROUTES.governmentProjectsMethodology}`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: `${SITE_URL}${SPEAKING_TIME_METHOD_PATH}`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${SITE_URL}/espace-presse`,
      // Static content: its date only moves when the mentions or credits change.
      lastModified: new Date(PRESS_SPACE_UPDATED_AT),
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${SITE_URL}/soutenir`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/mentions-legales`,
      lastModified: new Date(),
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: `${SITE_URL}/confidentialite`,
      lastModified: new Date(),
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: `${SITE_URL}/conditions-utilisation`,
      lastModified: new Date(),
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: `${SITE_URL}/support`,
      lastModified: new Date(),
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: `${SITE_URL}/elections/municipales-2026`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/elections/municipales-2026/carte`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${SITE_URL}/elections/municipales-2026/parite`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${SITE_URL}/elections/municipales-2026/cumul`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${SITE_URL}/elections/municipales-2026/maires`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.7,
    },
    // Bare page only: the ?dept= variant overlaps the department pages.
    {
      url: `${SITE_URL}/elections/municipales-2026/resultats`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${SITE_URL}/elections/senatoriales-2026/college-electoral`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.6,
    },
  ];

  const politicianPages: MetadataRoute.Sitemap = politicians.map((p) => ({
    url: `${SITE_URL}/politiques/${p.slug}`,
    lastModified: p.lastModified,
    changeFrequency: "weekly" as const,
    priority: 0.8,
  }));

  // Last 52 completed ISO weeks of /recap/[week] archives
  const recapPages: MetadataRoute.Sitemap = [];
  const now = new Date();
  for (let i = 1; i <= 52; i++) {
    const monday = getWeekStart(new Date(now.getTime() - i * 7 * 24 * 60 * 60 * 1000));
    const iso = getISOWeekString(monday);
    recapPages.push({
      url: `${SITE_URL}/recap/${iso}`,
      lastModified: monday,
      changeFrequency: "never" as const,
      priority: i <= 4 ? 0.7 : 0.5,
    });
  }

  return [...staticPages, ...recapPages, ...politicianPages, ...(await buildGovernmentPages())];
}

// « Gouvernements » section, only while its flag is on (the pages 404 otherwise). Directory,
// members list and each PUBLISHED government; a government's lastmod is the latest change of the
// government itself or of one of its functions. Called from inside the shard-0 cache entry:
// tagging it "feature-flags" lets the flag toggle (which purges that tag) refresh the shard.
async function buildGovernmentPages(): Promise<MetadataRoute.Sitemap> {
  cacheTag("feature-flags");
  // A failure here must not take down shard 0 (the rest of the sitemap).
  try {
    return await readGovernmentPages();
  } catch (error) {
    // eslint-disable-next-line no-console -- deliberate ops signal (Vercel logs)
    console.error("[sitemap] rubrique Gouvernements ignorée", error);
    Sentry.captureException(error, { tags: { sitemap: "gouvernements" } });
    return [];
  }
}

async function readGovernmentPages(): Promise<MetadataRoute.Sitemap> {
  if (!(await isFeatureEnabled("gouvernements"))) return [];

  const governments = await db.government.findMany({
    where: { publicationStatus: "PUBLISHED" },
    select: {
      slug: true,
      updatedAt: true,
      memberships: { select: { updatedAt: true }, orderBy: { updatedAt: "desc" }, take: 1 },
    },
    orderBy: { sequence: "asc" },
  });
  if (governments.length === 0) return [];

  const lastmods = governments.map((g) => {
    const latestMembership = g.memberships[0]?.updatedAt;
    return latestMembership && latestMembership > g.updatedAt ? latestMembership : g.updatedAt;
  });
  const pages: MetadataRoute.Sitemap = governments.map((g, i) => ({
    url: `${SITE_URL}/politiques/gouvernements/${g.slug}`,
    lastModified: lastmods[i],
    changeFrequency: "weekly" as const,
    priority: 0.7,
  }));
  const sectionLastmod = new Date(Math.max(...lastmods.map((d) => d.getTime())));

  return [
    {
      url: `${SITE_URL}/politiques/gouvernements`,
      lastModified: sectionLastmod,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/politiques/gouvernements/membres`,
      lastModified: sectionLastmod,
      changeFrequency: "weekly",
      priority: 0.7,
    },
    ...pages,
  ];
}

// Sitemap 1: Affairs + parties + elections + departments (priority 0.6-0.7)
async function buildAffairsPartiesElectionsDepartmentsSitemap(): Promise<MetadataRoute.Sitemap> {
  "use cache";
  cacheTag(...SITEMAP_SHARD_TAGS[1]);
  cacheLife("synced");

  const lastAffairUpdate = await db.affair.findFirst({
    where: {
      ...getPublishedAffairWhere(),
      status: {
        in: [
          "CONDAMNATION_DEFINITIVE",
          "CONDAMNATION_PREMIERE_INSTANCE",
          "APPEL_EN_COURS",
          "CONDAMNATION_EN_APPEL",
          "POURVOI_EN_CASSATION",
        ],
      },
    },
    orderBy: { updatedAt: "desc" },
    select: { updatedAt: true },
  });
  const condamnationsLastmod = lastAffairUpdate?.updatedAt ?? new Date();

  const condamnationsEntries: MetadataRoute.Sitemap = [
    {
      url: `${SITE_URL}/affaires/condamnations`,
      lastModified: condamnationsLastmod,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/affaires/condamnations?mandat=depute`,
      lastModified: condamnationsLastmod,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/affaires/condamnations?mandat=senateur`,
      lastModified: condamnationsLastmod,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    },
    {
      url: `${SITE_URL}/affaires/condamnations?mandat=gouvernement`,
      lastModified: condamnationsLastmod,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    },
    {
      url: `${SITE_URL}/affaires/condamnations?mandat=locaux`,
      lastModified: condamnationsLastmod,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    },
    {
      url: `${SITE_URL}/affaires/condamnations?certainty=etabli`,
      lastModified: condamnationsLastmod,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    },
    {
      url: `${SITE_URL}/affaires/condamnations?view=stats`,
      lastModified: condamnationsLastmod,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    },
  ];

  const programmesEnabled = await isFeatureEnabled("PROGRAMMES_ENABLED");
  const [affairs, parties, partiesWithProgramme, partiesWithAffairs, elections, affairCases] =
    await Promise.all([
      db.affair.findMany({
        where: getPublishedAffairWhere(),
        // Same content dates as the detail page, including published chronology changes.
        select: {
          slug: true,
          createdAt: true,
          updatedAt: true,
          verifiedAt: true,
          events: {
            where: PUBLIC_EVENT_WHERE,
            select: { status: true, publishedAt: true, createdAt: true, updatedAt: true },
          },
        },
        orderBy: { updatedAt: "desc" },
      }),
      // Same gate as the party page itself, so the sitemap never lists a URL that 404s.
      db.party.findMany({
        where: PUBLIC_PARTY_WHERE,
        select: { slug: true, updatedAt: true },
      }),
      // Mirrors the programme page's own indexability rule: a published platform, or a
      // presidential fiche that carries public measures.
      programmesEnabled
        ? db.party.findMany({
            where: {
              ...PUBLIC_PARTY_WHERE,
              slug: { not: null },
              OR: [
                { platforms: { some: { publicationStatus: "PUBLISHED" } } },
                {
                  candidacies: {
                    some: {
                      ...PUBLIC_PRESIDENTIAL_FICHE_WHERE,
                      election: { slug: PRESIDENTIELLE_2027_SLUG },
                    },
                  },
                },
              ],
            },
            select: { slug: true, updatedAt: true },
          })
        : Promise.resolve([]),
      db.party.findMany({
        where: {
          slug: { not: null },
          affairsAtTime: { some: getPublishedAffairWhere() },
        },
        select: { slug: true, updatedAt: true },
      }),
      db.election.findMany({
        select: { id: true, slug: true, updatedAt: true },
        orderBy: { round1Date: "desc" },
      }),
      db.affairCase.findMany({
        select: {
          slug: true,
          summary: true,
          updatedAt: true,
          affairs: {
            where: { ...getPublishedAffairWhere(), politician: PUBLIC_POLITICIAN_WHERE },
            select: { updatedAt: true },
          },
        },
      }),
    ]);

  // The presidentielle-2027 hub is noindex,follow until it clears its own publication gate
  // (spec §4, PUBLICATION_GATES.hub): below the gate there is nothing indexable to send
  // crawlers to, so announcing the URL here would spend crawl budget to reach a noindex.
  // Calls the plain loader rather than the cached getThemesIndex (the same choice
  // loadHubMeasureContext makes for the same authority), and imports isHubPublishable rather
  // than re-deriving its threshold.
  const presidentielle2027 = elections.find((e) => e.slug === PRESIDENTIELLE_2027_SLUG);
  const presidentialThemesIndex =
    presidentielle2027 === undefined
      ? null
      : await loadThemesIndex(presidentielle2027.id, PRESIDENTIELLE_2027_SLUG);
  // The loader applies isIndexableReaderGuide(), the same pure predicate used by route metadata.
  // The sitemap therefore cannot announce a glossary stub that the detail route marks noindex.
  const presidentialReaderGuides =
    presidentielle2027 === undefined
      ? []
      : await loadPresidentialReaderGuideIndex(presidentielle2027.id);
  const indexablePresidentialReaderGuides = presidentialReaderGuides.filter(
    (guide) => guide.indexable
  );
  const presidentielleHubPublishable =
    presidentialThemesIndex !== null &&
    isHubPublishable(presidentialThemesIndex.publishableSubjectPageCount);

  // Dossiers communs (#1479): the page's own predicate, applied to the same public members.
  const affairCasePages: MetadataRoute.Sitemap = affairCases
    .filter((c) =>
      isIndexableAffairCase({ publicFicheCount: c.affairs.length, summary: c.summary })
    )
    .map((c) => ({
      url: `${SITE_URL}/affaires/dossiers/${c.slug}`,
      lastModified: new Date(
        Math.max(c.updatedAt.getTime(), ...c.affairs.map((a) => a.updatedAt.getTime()))
      ),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    }));
  // The directory of cases (/affaires/dossiers): indexable once one case page is
  // (isIndexableAffairCaseDirectory), and affairCasePages holds exactly the indexable cases.
  const affairCaseDirectoryPages: MetadataRoute.Sitemap =
    affairCasePages.length > 0
      ? [
          {
            url: `${SITE_URL}/affaires/dossiers`,
            lastModified: new Date(
              Math.max(...affairCasePages.map((p) => new Date(p.lastModified ?? 0).getTime()))
            ),
            changeFrequency: "weekly" as const,
            priority: 0.6,
          },
        ]
      : [];

  const affairPages: MetadataRoute.Sitemap = affairs.map((a) => ({
    url: `${SITE_URL}/affaires/${a.slug}`,
    lastModified: getAffairContentDates(a).modifiedAt,
    changeFrequency: "monthly" as const,
    priority: 0.7,
  }));

  const partyPages: MetadataRoute.Sitemap = parties
    .filter((p) => p.slug)
    .map((p) => ({
      url: `${SITE_URL}/partis/${p.slug}`,
      lastModified: p.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    }));

  const partyProgrammePages: MetadataRoute.Sitemap = [
    ...(programmesEnabled
      ? [
          {
            url: `${SITE_URL}/programmes`,
            lastModified: new Date(),
            changeFrequency: "weekly" as const,
            priority: 0.8,
          },
        ]
      : []),
    ...partiesWithProgramme.map((p) => ({
      url: `${SITE_URL}/partis/${p.slug}/programme`,
      lastModified: p.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
  ];

  const partyAffairPages: MetadataRoute.Sitemap = partiesWithAffairs
    .filter((p) => p.slug)
    .map((p) => ({
      url: `${SITE_URL}/affaires/parti/${p.slug}`,
      lastModified: p.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    }));

  const electionPages: MetadataRoute.Sitemap = elections
    .filter((e) => e.slug !== PRESIDENTIELLE_2027_SLUG || presidentielleHubPublishable)
    .map((e) => ({
      url: `${SITE_URL}/elections/${e.slug}`,
      lastModified: e.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    }));

  // Presidential presentations: same predicate as the candidate pages (parrainages-robots.ts).
  const parrainagesPages: MetadataRoute.Sitemap = (
    await Promise.all(
      Object.keys(PARRAINAGES_ELECTIONS).map(async (slug) =>
        parrainagesSitemapEntries(SITE_URL, slug, await getParrainagesTableauDeBord(slug))
      )
    )
  ).flat();

  const presidentialDirectoryPages: MetadataRoute.Sitemap =
    presidentielleHubPublishable && presidentielle2027 !== undefined
      ? [
          {
            url: `${SITE_URL}/elections/${PRESIDENTIELLE_2027_SLUG}/candidats`,
            lastModified: presidentielle2027.updatedAt,
            changeFrequency: "weekly" as const,
            priority: 0.6,
          },
        ]
      : [];

  const presidentialSubjectPages: MetadataRoute.Sitemap =
    presidentielleHubPublishable && presidentialThemesIndex !== null
      ? [
          {
            url: `${SITE_URL}/elections/${PRESIDENTIELLE_2027_SLUG}/themes`,
            lastModified: presidentielle2027?.updatedAt ?? new Date(),
            changeFrequency: "weekly" as const,
            priority: 0.5,
          },
          ...presidentialThemesIndex.themes
            .filter((theme) => theme.publishable)
            .map((theme) => ({
              url: `${SITE_URL}/elections/${PRESIDENTIELLE_2027_SLUG}/themes/${theme.slug}`,
              lastModified: theme.lastReviewedAt ?? presidentielle2027?.updatedAt ?? new Date(),
              changeFrequency: "weekly" as const,
              priority: 0.6,
            })),
        ]
      : [];

  const presidentialReaderGuidePages: MetadataRoute.Sitemap =
    indexablePresidentialReaderGuides.length > 0
      ? [
          {
            url: `${SITE_URL}${presidentialReaderGuidesPath()}`,
            lastModified: indexablePresidentialReaderGuides.reduce(
              (latest, guide) => (guide.updatedAt > latest ? guide.updatedAt : latest),
              presidentielle2027?.updatedAt ?? new Date(0)
            ),
            changeFrequency: "weekly" as const,
            priority: 0.5,
          },
          ...indexablePresidentialReaderGuides.map((guide) => ({
            url: `${SITE_URL}${presidentialReaderGuidePath(guide.slug)}`,
            lastModified: guide.updatedAt,
            changeFrequency: "weekly" as const,
            priority: 0.5,
          })),
        ]
      : [];

  // Candidate fiches, only above their own publication gate (spec §4.1, indexation §4.2). The route
  // redirects to /politiques/[slug] below the gate, so announcing an unpublishable slug would spend
  // crawl budget on a redirect.
  //
  // Known freshness limit, and NOT an oversight: SITEMAP_SHARD_TAGS[1] is
  // ["affairs", "parties", "elections"], while publishing a measure or an extension busts
  // `election-measures:<id>` / `election-candidacies:<id>`. Neither is in that list, so this shard
  // refreshes on its cacheLife rather than on the write. The condition is pre-existing and identical
  // for the hub URL above, whose `presidentielleHubPublishable` guard already reads the themes index.
  // Fixing it means making a parameterised tag selectable, which is its own chantier.
  const candidateFichePages: MetadataRoute.Sitemap = [];
  if (presidentielle2027 !== undefined) {
    const candidates = await getPublicPresidentialCandidates(PRESIDENTIELLE_2027_SLUG);
    for (const candidate of candidates) {
      if (candidate.politicianSlug === null) continue;
      const stats = await getPublicMeasureStatsByCandidacy(candidate.id);
      const publishable = isFicheCandidatPublishable({
        statusSourced: candidate.sourceUrl !== null && candidate.sourceLabel !== null,
      });
      if (!publishable) continue;
      candidateFichePages.push({
        url: `${SITE_URL}/elections/${PRESIDENTIELLE_2027_SLUG}/candidats/${candidate.politicianSlug}`,
        lastModified: stats.lastReviewedAt ?? new Date(),
        changeFrequency: "weekly" as const,
        priority: 0.6,
      });
    }
  }

  // Same condition as the page's own robots metadata: listed once a measure cites an amount.
  const presidentialDeclaredAmounts =
    presidentielle2027 === undefined
      ? null
      : await loadPresidentialDeclaredAmounts(presidentielle2027.id, PRESIDENTIELLE_2027_SLUG);
  const presidentialDeclaredAmountsPage: MetadataRoute.Sitemap =
    presidentialDeclaredAmounts !== null && presidentialDeclaredAmounts.citingMeasureCount > 0
      ? [
          {
            url: `${SITE_URL}${PRESIDENTIAL_DECLARED_AMOUNTS_PATH}`,
            lastModified: presidentialDeclaredAmounts.lastReviewedAt ?? new Date(),
            changeFrequency: "weekly" as const,
            priority: 0.6,
          },
        ]
      : [];

  // Dated by the declarations themselves: the page changes when the HATVP publishes, not on
  // every build. Held out while no candidacy is published, like the page's own robots rule.
  const presidentialHatvpDeclarations =
    presidentielle2027 === undefined
      ? null
      : await loadPresidentialHatvpDeclarations(PRESIDENTIELLE_2027_SLUG);
  const presidentialHatvpDeclarationsPage: MetadataRoute.Sitemap =
    presidentialHatvpDeclarations !== null && presidentialHatvpDeclarations.totals.candidacies > 0
      ? [
          {
            url: `${SITE_URL}${PRESIDENTIAL_HATVP_DECLARATIONS_PATH}`,
            ...(presidentialHatvpDeclarations.lastUpdatedAt
              ? { lastModified: presidentialHatvpDeclarations.lastUpdatedAt }
              : {}),
            changeFrequency: "weekly" as const,
            priority: 0.6,
          },
        ]
      : [];

  const presidentialAffairs = await getPresidentialAffairs(PRESIDENTIELLE_2027_SLUG);
  const presidentialAffairsPage: MetadataRoute.Sitemap =
    presidentialAffairs.total > 0
      ? [
          {
            url: `${SITE_URL}/elections/${PRESIDENTIELLE_2027_SLUG}/affaires-judiciaires`,
            lastModified: new Date(),
            changeFrequency: "daily" as const,
            priority: 0.6,
          },
        ]
      : [];

  // Same condition as the page's own robots metadata: listed from the first Arcom file.
  const presidentialSpeakingTime = await getPresidentialSpeakingTime(PRESIDENTIELLE_2027_SLUG);
  const presidentialSpeakingTimeSource =
    presidentialSpeakingTime?.phases[0]?.source ?? presidentialSpeakingTime?.monthly?.source;
  const presidentialSpeakingTimePage: MetadataRoute.Sitemap =
    presidentialSpeakingTimeSource && hasPresidentialSpeakingTime(presidentialSpeakingTime)
      ? [
          {
            url: `${SITE_URL}${PRESIDENTIAL_SPEAKING_TIME_PATH}`,
            lastModified: new Date(presidentialSpeakingTimeSource.publishedAt),
            changeFrequency: "weekly" as const,
            priority: 0.6,
          },
        ]
      : [];

  // Same verdict as the page: the statistics section on (else the page is a 404) and a monthly
  // file imported (else it is noindex).
  const [partySpeakingTime, statsEnabled] = await Promise.all([
    getPartySpeakingTime(),
    isFeatureEnabled("STATISTIQUES_SECTION"),
  ]);
  const latestPartySource = partySpeakingTime?.sources
    .map((source) => source.publishedAt)
    .sort()
    .at(-1);
  const partySpeakingTimePage: MetadataRoute.Sitemap =
    statsEnabled && partySpeakingTime && latestPartySource
      ? [
          {
            url: `${SITE_URL}${PARTY_SPEAKING_TIME_PATH}`,
            lastModified: new Date(latestPartySource),
            changeFrequency: "monthly" as const,
            priority: 0.7,
          },
        ]
      : [];

  // Listed only once a case is published, like the page's own robots rule: an empty page has
  // nothing to send a reader to.
  const slappStats = await getSlappStats();
  const slappPage: MetadataRoute.Sitemap =
    slappStats.total > 0
      ? [
          {
            url: `${SITE_URL}/procedures-baillons`,
            lastModified: new Date(),
            changeFrequency: "weekly" as const,
            priority: 0.7,
          },
        ]
      : [];

  const presidentialMeasurePages: MetadataRoute.Sitemap =
    presidentielle2027 === undefined
      ? []
      : (
          await db.measure.findMany({
            where: {
              electionId: presidentielle2027.id,
              ...PUBLIC_PRESIDENTIAL_MEASURE_WHERE,
            },
            select: { slug: true, updatedAt: true },
            orderBy: { updatedAt: "desc" },
          })
        ).map((measure) => ({
          url: `${SITE_URL}/elections/${PRESIDENTIELLE_2027_SLUG}/mesures/${measure.slug}`,
          lastModified: measure.updatedAt,
          changeFrequency: "weekly" as const,
          priority: 0.6,
        }));

  const departmentPages: MetadataRoute.Sitemap = Object.values(DEPARTMENTS).map((dept) => ({
    url: `${SITE_URL}${territoireDepartementPath(getDepartmentSlug(dept.name))}`,
    lastModified: new Date(),
    changeFrequency: "weekly" as const,
    priority: 0.6,
  }));

  const themePages: MetadataRoute.Sitemap = [
    {
      url: `${SITE_URL}/parlement/votes/themes`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.7,
    },
    ...getAllLegacyThemeSlugs().map((slug) => ({
      url: `${SITE_URL}/parlement/votes/themes/${slug}`,
      lastModified: new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
  ];

  return [
    ...condamnationsEntries,
    ...affairPages,
    ...affairCaseDirectoryPages,
    ...affairCasePages,
    ...partyPages,
    ...partyProgrammePages,
    ...partyAffairPages,
    ...electionPages,
    ...parrainagesPages,
    ...presidentialDirectoryPages,
    ...presidentialSubjectPages,
    ...presidentialReaderGuidePages,
    ...presidentialAffairsPage,
    ...presidentialDeclaredAmountsPage,
    ...presidentialHatvpDeclarationsPage,
    ...presidentialSpeakingTimePage,
    ...partySpeakingTimePage,
    ...slappPage,
    ...candidateFichePages,
    ...presidentialMeasurePages,
    ...departmentPages,
    ...themePages,
  ];
}

// Sitemap 2: the indexable legislative dossiers (priority 0.6) + parliamentary groups (0.7).
//
// A dossier is announced when its page is indexable, by isIndexableDossier() from
// src/lib/seo/dossier-robots.ts fed with the same counts as the page: a vote, an amendment, an
// adoption, a published programme measure, or a second reading stage. A dossier filed and never
// examined is noindex on its page (1,875 of 2,503 on 2026-12-08), so announcing it would only
// spend crawl budget. There is no recency cap: the old cap of 300 left out most voted and adopted
// texts. Batched reads of a few thousand rows, cached with the shard, far under the 50,000 URLs a
// sitemap file may hold.
async function buildDossiersSitemap(): Promise<MetadataRoute.Sitemap> {
  "use cache";
  cacheTag(...SITEMAP_SHARD_TAGS[2]);
  cacheLife("synced");

  // One bounded batch for dates, no per-dossier vote reads. updatedAt includes sync rotation.
  const [dossiers, lastVotes, amendedDossiers, dossiersWithProgrammes] = await Promise.all([
    db.legislativeDossier.findMany({
      where: { slug: { not: null } },
      select: {
        id: true,
        slug: true,
        filingDate: true,
        adoptionDate: true,
        summaryDate: true,
        timeline: true,
      },
      orderBy: { filingDate: "desc" },
    }),
    db.scrutin.groupBy({
      by: ["dossierLegislatifId"],
      where: { dossierLegislatifId: { not: null } },
      _max: { votingDate: true },
    }),
    // One row per amended dossier (a few hundred), whatever the number of amendments.
    db.amendment.groupBy({ by: ["dossierId"], where: { dossierId: { not: null } } }),
    getDossierIdsWithProgrammes(),
  ]);
  const amendedDossierIds = new Set(amendedDossiers.map((a) => a.dossierId));
  const programmeDossierIds = new Set(dossiersWithProgrammes);
  const lastVoteByDossier = new Map(
    lastVotes.map((vote) => [vote.dossierLegislatifId, vote._max.votingDate])
  );

  // Same perimeter as the /parlement/groupes listing (getGroupesListing + seatCount > 0):
  // current-legislature AN groups and Senate groups (legislature null), each with at least one
  // current member. A group with no current member is hidden from the listing, so it is not
  // announced either.
  const groups = await db.parliamentaryGroup.findMany({
    where: {
      slug: { not: null },
      OR: [{ legislature: CURRENT_LEGISLATURE }, { legislature: null }],
      mandates: { some: { mandate: { isCurrent: true } } },
    },
    select: { slug: true, updatedAt: true },
    orderBy: { code: "asc" },
  });

  const dossierPages: MetadataRoute.Sitemap = dossiers
    .filter(
      (d) =>
        d.slug &&
        isIndexableDossier({
          scrutinCount: lastVoteByDossier.has(d.id) ? 1 : 0,
          amendmentCount: amendedDossierIds.has(d.id) ? 1 : 0,
          adopted: d.adoptionDate !== null,
          publicMeasureCount: programmeDossierIds.has(d.id) ? 1 : 0,
          procedureStages: countProcedureStages(d.timeline),
        })
    )
    .map((d) => ({
      url: `${SITE_URL}/parlement/dossiers/${d.slug}`,
      lastModified: dossierContentDate(d, lastVoteByDossier.get(d.id) ?? null),
      changeFrequency: "weekly" as const,
      priority: 0.6,
    }));

  const groupPages: MetadataRoute.Sitemap = groups.map((g) => ({
    url: `${SITE_URL}/parlement/groupes/${g.slug}`,
    lastModified: g.updatedAt,
    changeFrequency: "weekly" as const,
    priority: 0.7,
  }));

  return [...dossierPages, ...groupPages];
}

// Sitemap 3: Top 500 indexable scrutins by recency (priority 0.4).
// Bare amendment scrutins (no key-vote flag, no citizen impact), article votes with neither a
// dossier nor a sole article, and scrutins with no ballot recorded are excluded: they are noindex,follow on the page itself, so
// announcing them here only spends crawl budget to reach a noindex. This query mirrors
// isIndexableScrutin() from src/lib/seo/scrutin-robots.ts, keep both in sync (guarded
// by src/lib/seo/__tests__/indexation-doctrine.test.ts).
async function buildScrutinsSitemap(): Promise<MetadataRoute.Sitemap> {
  "use cache";
  cacheTag(...SITEMAP_SHARD_TAGS[3]);
  cacheLife("synced");

  // Raw SQL rather than findMany, for the same reason as the politician shard above:
  // isIndexableScrutin() reads text through trim(), so only btrim() gives the SQL side
  // the same verdict on a value made of whitespace. `IS DISTINCT FROM` keeps an unknown
  // type fail-open, like the predicate. An article vote passes on its dossier or on a title that
  // names a sole article (`isSingleArticleTitle`), else on the editorial signals of an amendment.
  const scrutins = await db.$queryRaw<Array<{ slug: string; updatedAt: Date }>>(Prisma.sql`
    SELECT s."slug", s."updatedAt"
    FROM "Scrutin" s
    LEFT JOIN "ScrutinImportance" i ON i."scrutinId" = s."id"
    WHERE s."slug" IS NOT NULL
      AND (s."votesFor" + s."votesAgainst" + s."votesAbstain") > 0
      AND (
        (s."type" IS DISTINCT FROM 'AMENDEMENT' AND s."type" IS DISTINCT FROM 'ARTICLE')
        OR (
          s."type" = 'ARTICLE'
          AND (s."dossierLegislatifId" IS NOT NULL OR s."title" ILIKE '%article unique%')
        )
        OR COALESCE(i."isKeyVote", false)
        OR btrim(COALESCE(s."citizenImpact", ''), E' \t\n\r') <> ''
      )
    ORDER BY s."votingDate" DESC
    LIMIT 500
  `);

  // The monthly archives: the path by which a crawler reaches the scrutins this shard does not
  // list. Only the current month still changes.
  const months = await getVoteArchiveMonths();
  const archivePages: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}${ROUTES.voteArchives}`, changeFrequency: "weekly", priority: 0.5 },
    // Every motion de censure on one page, linked to each motion's scrutin.
    { url: `${SITE_URL}${ROUTES.motionsDeCensure}`, changeFrequency: "weekly", priority: 0.6 },
    ...months.map((m, i) => ({
      url: `${SITE_URL}${voteArchiveMonthPath(m)}`,
      changeFrequency: i === 0 ? ("daily" as const) : ("yearly" as const),
      priority: 0.4,
    })),
  ];

  const scrutinPages: MetadataRoute.Sitemap = scrutins.map((s) => ({
    url: `${SITE_URL}/parlement/votes/${s.slug}`,
    lastModified: s.updatedAt,
    changeFrequency: "monthly" as const,
    priority: 0.4,
  }));

  return [...archivePages, ...scrutinPages];
}

// Sitemap 4: Top 200 communes by population, restricted to those with candidacies (priority 0.6)
async function buildCommunesSitemap(): Promise<MetadataRoute.Sitemap> {
  "use cache";
  cacheTag(...SITEMAP_SHARD_TAGS[4]);
  cacheLife("synced");

  const communes: Array<{ id: string }> = await db.$queryRaw`
    SELECT DISTINCT c.id, c.population
    FROM "Commune" c
    INNER JOIN "Candidacy" ca ON ca."communeId" = c.id
    ORDER BY c.population DESC NULLS LAST
    LIMIT 200
  `;

  return communes.map((c) => ({
    url: `${SITE_URL}/elections/municipales-2026/communes/${c.id}`,
    lastModified: new Date(),
    changeFrequency: "weekly" as const,
    priority: 0.6,
  }));
}

// Sitemap 5: Territoires (#1052). The entry page and the 18 region pages are always indexable.
// Commune pages only when isIndexableTerritoireCommune() says so (src/lib/seo/territoire-robots.ts):
// known population at or above the floor AND an established mayor. The SQL mirrors that predicate
// and the rule of getMaireStatus() (src/lib/data/elus.ts): exactly one current MAIRE mandate
// outside any PLM sector, on a public profile. Counted before the public filter, so a commune with
// two current mayors stays out even when only one of them is public. Unknown population stays out:
// the page is not presumed rich. Then the intercommunality and canton pages their predicates keep
// (lot D). About 13,300 URLs, well under the 50,000 a sitemap file may hold.
async function buildTerritoiresSitemap(): Promise<MetadataRoute.Sitemap> {
  "use cache";
  cacheTag(...SITEMAP_SHARD_TAGS[5]);
  cacheLife("synced");

  const communes = await db.$queryRaw<
    Array<{ id: string; name: string; lastmod: Date; electionsLastmod: Date | null }>
  >(Prisma.sql`
    SELECT c."id", c."name", maire."lastmod",
      (
        SELECT MAX(r."updatedAt") FROM "CommuneElectionRound" r WHERE r."communeId" = c."id"
      ) AS "electionsLastmod"
    FROM "Commune" c
    JOIN (
      SELECT ml."communeId", MAX(m."updatedAt") AS "lastmod"
      FROM "Mandate" m
      JOIN "MandateLocal" ml ON ml."mandateId" = m."id"
      JOIN "Politician" p ON p."id" = m."politicianId"
      WHERE m."type" = 'MAIRE'
        AND m."isCurrent" = true
        AND ml."sectorLabel" IS NULL
        AND ml."communeId" IS NOT NULL
      GROUP BY ml."communeId"
      HAVING COUNT(*) = 1
        AND bool_and(p."publicationStatus" = ${PUBLIC_POLITICIAN_PUBLICATION_STATUS})
    ) maire ON maire."communeId" = c."id"
    WHERE c."population" IS NOT NULL
      AND c."population" >= ${TERRITOIRE_COMMUNE_MIN_POPULATION}
    ORDER BY c."population" DESC, c."id"
  `);

  // Intercommunality pages: isIndexableTerritoireIntercommunalite(), a communautaire council in
  // the register. Same page conditions as getIntercommunalitePage(): not the Métropole de Lyon,
  // at least one open membership. No cast on "niveau": it would bypass its index (1 s, not 50 ms).
  const intercommunalites = await db.$queryRaw<
    Array<{ siren: string; name: string; lastmod: Date }>
  >(Prisma.sql`
    SELECT i."siren", i."name", MAX(m."importedAt") AS "lastmod"
    FROM "Intercommunalite" i
    JOIN "ConseilMembre" m ON m."niveau" = 'COMMUNAUTAIRE' AND m."territoryCode" = i."siren"
    WHERE i."nature"::text <> 'MET69'
      AND EXISTS (
        SELECT 1 FROM "CommuneIntercommunalite" ci
        WHERE ci."siren" = i."siren" AND ci."validTo" IS NULL
      )
    GROUP BY i."siren", i."name"
    ORDER BY i."siren"
  `);

  // Canton pages: isIndexableTerritoireCanton(), per-commune results for the canton AND at least
  // one councillor in the register. One name per canton code in the candidacies (measured
  // 2026-11-29), the name the page builds its address from. Each side is grouped by code before
  // the join: joined row by row, the planner expected one row and looped 31 million times (9 s).
  const cantons = await db.$queryRaw<Array<{ code: string; name: string; lastmod: Date }>>(
    Prisma.sql`
    WITH cantons AS (
      SELECT substr(k."constituencyCode", 5) AS "code", MIN(k."constituencyName") AS "name"
      FROM "Candidacy" k
      JOIN "Election" e ON e."id" = k."electionId" AND e."slug" = ${CANTON_ELECTION_SLUG}
      WHERE k."constituencyCode" LIKE 'CAN-%'
        AND k."constituencyName" IS NOT NULL
        AND EXISTS (SELECT 1 FROM "CommuneCandidacyResult" v WHERE v."candidacyId" = k."id")
      GROUP BY 1
    ), elus AS (
      SELECT m."subdivisionCode" AS "code", MAX(m."importedAt") AS "lastmod"
      FROM "ConseilMembre" m
      WHERE m."niveau" = 'DEPARTEMENTAL' AND m."subdivisionCode" IS NOT NULL
      GROUP BY 1
    )
    SELECT c."code", c."name", el."lastmod"
    FROM cantons c JOIN elus el ON el."code" = c."code"
    ORDER BY 1
  `
  );

  // Conseil pages: isIndexableConseilMunicipal(), an indexable commune (the set above) of
  // CONSEIL_PAGE_MIN_POPULATION and more with at least one published document. The type filter
  // reads the COM rows of the table (68 000 on 2027-01-01).
  const conseils = await db.$queryRaw<Array<{ code: string; lastmod: Date }>>(Prisma.sql`
    SELECT e."territoryCode" AS "code", MAX(e."createdAt") AS "lastmod"
    FROM "TerritoireEvenement" e
    JOIN "Commune" c ON c."id" = e."territoryCode"
    WHERE e."type" = 'DOCUMENT_CONSEIL_MUNICIPAL'
      AND e."territoryType" = 'COM'
      AND e."status" = 'PUBLISHED'
      AND c."population" >= ${CONSEIL_PAGE_MIN_POPULATION}
    GROUP BY 1
  `);
  const communeNoms = new Map(communes.map((c) => [c.id, c.name]));
  const conseilPages = conseils.flatMap((c) => {
    const name = communeNoms.get(c.code);
    return name ? [{ path: territoireCommuneConseilPath(c.code, name), lastmod: c.lastmod }] : [];
  });

  const sectionLastmod = communes.reduce<Date | null>(
    (latest, c) => (latest === null || c.lastmod > latest ? c.lastmod : latest),
    null
  );
  // Budget sub-pages: only those isIndexableTerritoireBudget() keeps (departments and regions with
  // accounts of their own), and only once their scale's batch is published, so the sitemap never
  // lists a page that answers 404.
  const echellesComptes = await getEchellesComptesPubliees();
  const budgetPages = [
    ...(echellesComptes.includes("REG")
      ? REGIONS.filter((r) => isIndexableTerritoireBudget("REG", r.code)).map((r) =>
          territoireRegionBudgetPath(r.slug)
        )
      : []),
    ...(echellesComptes.includes("DEP")
      ? REGIONS.flatMap((r) => r.departmentCodes)
          .filter((code) => isIndexableTerritoireBudget("DEP", code) && DEPARTMENTS[code])
          .map((code) =>
            territoireDepartementBudgetPath(getDepartmentSlug(DEPARTMENTS[code]!.name))
          )
      : []),
  ];

  return [
    {
      url: `${SITE_URL}${TERRITOIRES_PATH}`,
      lastModified: sectionLastmod ?? new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    },
    {
      url: `${SITE_URL}${TERRITOIRES_DONNEES_PATH}`,
      lastModified: sectionLastmod ?? new Date(),
      changeFrequency: "monthly" as const,
      priority: 0.4,
    },
    // Static method pages of "Le territoire en chiffres".
    ...REPERE_METHODES.map((m) => ({
      url: `${SITE_URL}${repereMethodePath(m.slug)}`,
      lastModified: sectionLastmod ?? new Date(),
      changeFrequency: "monthly" as const,
      priority: 0.4,
    })),
    {
      url: `${SITE_URL}${TERRITOIRES_METHODE_RAPPORTS_CRC_PATH}`,
      lastModified: sectionLastmod ?? new Date(),
      changeFrequency: "monthly" as const,
      priority: 0.4,
    },
    ...REGIONS.map((region) => ({
      url: `${SITE_URL}${territoireRegionPath(region.slug)}`,
      lastModified: sectionLastmod ?? new Date(),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
    ...budgetPages.map((path) => ({
      url: `${SITE_URL}${path}`,
      lastModified: sectionLastmod ?? new Date(),
      changeFrequency: "monthly" as const,
      priority: 0.4,
    })),
    ...communes.map((c) => ({
      url: `${SITE_URL}${territoireCommunePath(c.id, c.name)}`,
      lastModified: c.lastmod,
      changeFrequency: "monthly" as const,
      priority: 0.5,
    })),
    ...conseilPages.map((p) => ({
      url: `${SITE_URL}${p.path}`,
      lastModified: p.lastmod,
      changeFrequency: "monthly" as const,
      priority: 0.4,
    })),
    ...intercommunalites.map((i) => ({
      url: `${SITE_URL}${territoireIntercommunalitePath(i.siren, i.name)}`,
      lastModified: i.lastmod,
      changeFrequency: "monthly" as const,
      priority: 0.5,
    })),
    ...cantons.map((c) => ({
      url: `${SITE_URL}${territoireCantonPath(c.code, c.name)}`,
      lastModified: c.lastmod,
      changeFrequency: "monthly" as const,
      priority: 0.4,
    })),
    // Dedicated elections page: same commune set, and only when results are recorded, so the
    // sitemap never lists a page that answers 404. Its lastmod follows the results, not the mayor.
    ...communes
      .filter((c) => c.electionsLastmod != null)
      .map((c) => ({
        url: `${SITE_URL}${territoireCommuneElectionsPath(c.id, c.name)}`,
        lastModified: c.electionsLastmod as Date,
        changeFrequency: "monthly" as const,
        priority: 0.4,
      })),
  ];
}

// Sitemap 6: fact-checks that carry Poligraph's own context (priority 0.5). The rule is
// isIndexableFactCheck() from src/lib/seo/factcheck-robots.ts, fed by getFactCheckContext():
// exactly one claimant on a published profile, a block specific to the claim (a vote of the author
// on the UTC day of the claim, votes or published programme measures on its validated theme)
// AND a block that situates the author (a record of FACTCHECK_RECORD_MIN_TOTAL public fact-checks or more, or a
// sourced 2027 candidacy). Keep both in sync. The other fact-checks are noindex,follow on the page
// and stay out of this list. The shard also lists the indexable landing pages
// /factchecks/politique/[slug] (priority 0.6).
async function buildFactChecksSitemap(): Promise<MetadataRoute.Sitemap> {
  "use cache";
  cacheTag(...SITEMAP_SHARD_TAGS[6]);
  cacheLife("synced");

  // A programme also disappears when its candidate fiche is unpublished.
  const election = await db.election.findUnique({
    where: { slug: PRESIDENTIELLE_2027_SLUG },
    select: { id: true },
  });
  if (election) cacheTag(`election-candidacies:${election.id}`);

  const factChecks = await db.$queryRaw<Array<{ slug: string; updatedAt: Date }>>(Prisma.sql`
    WITH claimant AS (
      SELECT m."factCheckId", min(m."politicianId") AS "politicianId"
      FROM "FactCheckMention" m
      JOIN "Politician" p ON p."id" = m."politicianId"
        AND p."publicationStatus" = ${PUBLIC_POLITICIAN_PUBLICATION_STATUS}
      WHERE m."isClaimant"
      GROUP BY m."factCheckId"
      HAVING count(*) = 1
    )
    SELECT fc."slug", fc."updatedAt"
    FROM "FactCheck" fc
    JOIN claimant c ON c."factCheckId" = fc."id"
    WHERE ${getPublicFactCheckSqlWhere("fc")}
      AND fc."slug" IS NOT NULL
      -- A block specific to this claim.
      AND (
        (fc."claimDate" IS NOT NULL AND EXISTS (
          SELECT 1 FROM "Vote" v
          JOIN "Scrutin" s ON s."id" = v."scrutinId"
          WHERE v."politicianId" = c."politicianId"
            AND v."position"::text IN (${Prisma.join([...PARTICIPATION_POSITIONS])})
            AND s."votingDate" >= date_trunc('day', fc."claimDate")
            AND s."votingDate" < date_trunc('day', fc."claimDate") + interval '1 day'
        ))
        OR (fc."themeReviewedAt" IS NOT NULL
          AND fc."theme"::text IN (${Prisma.join([...SCRUTIN_THEMES])})
          AND EXISTS (
            SELECT 1 FROM "Vote" v
            JOIN "Scrutin" s ON s."id" = v."scrutinId"
            WHERE v."politicianId" = c."politicianId"
              AND v."position"::text IN (${Prisma.join([...PARTICIPATION_POSITIONS])})
              AND s."theme" = fc."theme"
          ))
        OR (fc."themeReviewedAt" IS NOT NULL
          AND fc."theme"::text IN (${Prisma.join([...SCRUTIN_THEMES])})
          AND EXISTS (
            SELECT 1 FROM "Measure" me
            JOIN "Candidacy" ca ON ca."id" = me."candidacyId"
            JOIN "Election" ce ON ce."id" = ca."electionId"
            JOIN "Election" e ON e."id" = me."electionId"
            JOIN "MeasureRevision" mr ON mr."id" = me."publishedRevisionId"
            JOIN "CandidacyPresidential" cp ON cp."candidacyId" = ca."id"
            WHERE ca."politicianId" = c."politicianId"
              AND ce."slug" = ${PRESIDENTIELLE_2027_SLUG}
              AND e."slug" = ${PRESIDENTIELLE_2027_SLUG}
              AND me."publicationStatus" = 'PUBLISHED'
              AND me."withdrawnAt" IS NULL
              -- Same reading as queryThemeProgramme: the theme itself or a finer measure theme.
              AND (
                me."theme" = fc."theme"
                OR (me."theme"::text, fc."theme"::text) IN (${Prisma.join(
                  BROADER_THEME_PAIRS.map(
                    ([measureTheme, parliamentTheme]) =>
                      Prisma.sql`(${measureTheme}, ${parliamentTheme})`
                  )
                )})
              )
              -- PUBLIC_PRESIDENTIAL_MEASURE_WHERE / PUBLIC_MEASURE_REVISION_WHERE.
              AND mr."reviewedAt" IS NOT NULL
              AND mr."publishedAt" IS NOT NULL
              AND mr."supersededAt" IS NULL
              AND mr."discardedAt" IS NULL
              AND mr."rejectedAt" IS NULL
              AND EXISTS (
                SELECT 1 FROM "MeasureSource" ms WHERE ms."measureRevisionId" = mr."id"
              )
              -- PUBLIC_PRESIDENTIAL_FICHE_WHERE. The claimant join already proves a public person.
              AND ca."status" IS NOT NULL
              AND ca."sourceUrl" IS NOT NULL
              AND ca."sourceLabel" IS NOT NULL
              AND cp."publicationStatus" = 'PUBLISHED'
              AND EXISTS (
                SELECT 1 FROM "Measure" pm
                JOIN "MeasureRevision" pr ON pr."id" = pm."publishedRevisionId"
                JOIN "MeasureSource" ps ON ps."measureRevisionId" = pr."id"
                WHERE pm."candidacyId" = ca."id"
                  AND pm."publicationStatus" = 'PUBLISHED'
                  AND pm."withdrawnAt" IS NULL
                  AND pr."reviewedAt" IS NOT NULL
                  AND pr."publishedAt" IS NOT NULL
                  AND pr."supersededAt" IS NULL
                  AND pr."discardedAt" IS NULL
                  AND pr."rejectedAt" IS NULL
                  AND ps."tier" = 'PRIMARY'
              )
          ))
      )
      -- A block that situates the author.
      AND (
        (
          SELECT count(*) FROM "FactCheckMention" m2
          JOIN "FactCheck" fc2 ON fc2."id" = m2."factCheckId"
          WHERE m2."politicianId" = c."politicianId" AND m2."isClaimant"
            AND ${getPublicFactCheckSqlWhere("fc2")}
        ) >= ${FACTCHECK_RECORD_MIN_TOTAL}
        OR EXISTS (
          SELECT 1 FROM "Candidacy" ca
          JOIN "Election" e ON e."id" = ca."electionId"
          WHERE ca."politicianId" = c."politicianId"
            AND e."slug" = ${PRESIDENTIELLE_2027_SLUG}
            AND ca."status" IS NOT NULL
            AND ca."sourceUrl" IS NOT NULL
            AND ca."sourceLabel" IS NOT NULL
        )
      )
    ORDER BY fc."publishedAt" DESC
  `);

  // The landing pages /factchecks/politique/[slug], mirroring isIndexableFactCheckPolitician():
  // a published politician with at least FACTCHECK_POLITICIAN_MIN_CLAIMS public fact-checks with a
  // slug, counted as the page counts them: the claims they made, plus the fact-checks about them on
  // a confirmed mention (one mention per fact-check and politician, so a fact-check counts once).
  const politicians = await db.$queryRaw<Array<{ slug: string; lastModified: Date }>>(Prisma.sql`
    SELECT p."slug", max(fc."updatedAt") AS "lastModified"
    FROM "Politician" p
    JOIN "FactCheckMention" m ON m."politicianId" = p."id"
      AND (m."isClaimant" OR ${getConfirmedMentionSqlWhere("m")})
    JOIN "FactCheck" fc ON fc."id" = m."factCheckId"
    WHERE p."publicationStatus" = ${PUBLIC_POLITICIAN_PUBLICATION_STATUS}
      AND ${getPublicFactCheckSqlWhere("fc")}
      AND fc."slug" IS NOT NULL
    GROUP BY p."id", p."slug"
    HAVING count(DISTINCT fc."id") >= ${FACTCHECK_POLITICIAN_MIN_CLAIMS}
    ORDER BY p."slug"
  `);

  return [
    ...politicians.map((p) => ({
      url: `${SITE_URL}/factchecks/politique/${p.slug}`,
      lastModified: p.lastModified,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
    ...factChecks.map((fc) => ({
      url: `${SITE_URL}/factchecks/${fc.slug}`,
      lastModified: fc.updatedAt,
      changeFrequency: "monthly" as const,
      priority: 0.5,
    })),
  ];
}
