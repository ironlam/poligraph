/**
 * Read-only measure coverage audit: for each 2027 presidential candidacy, the pages of its
 * official sites never used as a measure source, or changed since we last read them.
 * Reads the database and the registered sites; writes nothing. Method:
 * docs/editorial/import-mesures-methode.md.
 */
import {
  CANDIDATS_SOURCES_PROGRAMME,
  type SiteProgramme,
} from "@/config/candidats-sources-programme";
import { estAdresseDuSite, lireTexteSiteCampagne } from "@/lib/api/site-campagne";
import { db } from "@/lib/db";
import { getElectionIdBySlug } from "@/lib/elections/election-id";
import {
  estPageDeContenu,
  lecturesDesSources,
  liensInternes,
  lireSitemap,
  pagesARelire,
  sitemapsDeRobots,
  type AuditCandidature,
  type PageSite,
} from "@/lib/measures/coverage-audit";

const ELECTION_SLUG = "presidentielle-2027";

/** A sitemap index deeper or wider than this is a news archive, not a programme. */
const MAX_SITEMAPS_PAR_SITE = 40;
/** Largest site read on 2026-12-25: upr.fr, about 4,700 pages. */
const MAX_PAGES_PAR_SITE = 20_000;
const SITEMAPS_USUELS = ["/sitemap.xml", "/sitemap_index.xml", "/wp-sitemap.xml"];

/** Pause between two requests to the same site: an audit, not a crawl race. */
const PAUSE_MS = 250;

async function lireTexte(url: string, origine: string): Promise<string | null> {
  await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  // Old robots.txt files still declare http sitemaps: the same address over https.
  return lireTexteSiteCampagne(url.replace(/^http:\/\//i, "https://"), origine);
}

/** Every content page a site declares (sitemaps) or links from its entry pages. */
export async function lirePagesSite(
  site: SiteProgramme
): Promise<{ pages: PageSite[]; erreur: string | null }> {
  const robots = await lireTexte(`${site.origine}/robots.txt`, site.origine);
  let aLire = [...(site.sitemaps ?? []), ...(robots ? sitemapsDeRobots(robots) : [])];
  if (aLire.length === 0) aLire = SITEMAPS_USUELS.map((chemin) => `${site.origine}${chemin}`);

  const pages = new Map<string, PageSite>();
  const lus = new Set<string>();
  while (aLire.length > 0 && lus.size < MAX_SITEMAPS_PAR_SITE && pages.size < MAX_PAGES_PAR_SITE) {
    const sitemap = aLire.shift()!;
    if (lus.has(sitemap) || sitemap.endsWith(".gz")) continue;
    lus.add(sitemap);
    const xml = await lireTexte(sitemap, site.origine);
    if (!xml) continue;
    const contenu = lireSitemap(xml);
    aLire.push(...contenu.sitemaps);
    for (const page of contenu.pages) {
      if (!pages.has(page.url)) pages.set(page.url, page);
    }
  }

  for (const entree of site.pages ?? [`${site.origine}/`]) {
    const html = await lireTexte(entree, site.origine);
    if (!html) continue;
    for (const url of liensInternes(html, entree)) {
      const connue = pages.get(url);
      pages.set(url, connue ? { ...connue, lien: true } : { url, lastmod: null, lien: true });
    }
  }

  const retenues = [...pages.values()].filter(
    (page) =>
      estAdresseDuSite(page.url, site.origine) &&
      estPageDeContenu(page.url, site.inclure, site.contient)
  );
  return {
    pages: retenues.slice(0, MAX_PAGES_PAR_SITE),
    erreur: retenues.length === 0 ? "aucune page lue" : null,
  };
}

export interface OptionsAuditCouverture {
  /** Limit the audit to one fiche slug. */
  candidat?: string;
  /** Read the database only: list candidacies and their last reading, no site fetched. */
  sansReseau?: boolean;
}

export async function auditerCouvertureMesures(
  options: OptionsAuditCouverture = {}
): Promise<AuditCandidature[]> {
  const electionId = await getElectionIdBySlug(ELECTION_SLUG);
  if (!electionId) throw new Error(`Élection ${ELECTION_SLUG} introuvable.`);
  // About forty declared candidacies in December 2026: one row each.
  const candidatures = await db.candidacy.findMany({
    where: {
      electionId,
      status: { in: ["DECLARE", "OFFICIAL"] },
      ...(options.candidat ? { politician: { slug: options.candidat } } : {}),
    },
    select: { id: true, politician: { select: { slug: true, fullName: true } } },
  });

  const audits: AuditCandidature[] = [];
  for (const candidature of candidatures) {
    if (!candidature.politician) continue;
    const { slug, fullName } = candidature.politician;
    const [mesuresPubliees, mesuresEnAttente, historique] = await Promise.all([
      db.measure.count({
        where: {
          candidacyId: candidature.id,
          publishedRevisionId: { not: null },
          withdrawnAt: null,
        },
      }),
      db.measure.count({ where: { candidacyId: candidature.id, publishedRevisionId: null } }),
      // Every revision of every measure, rejected ones included: a page read and refused is a
      // page read. Bounded by the candidacy's corpus (largest on 2026-12-25: about 3,000 source
      // rows over every revision).
      db.measure.findMany({
        where: { candidacyId: candidature.id },
        select: {
          revisions: {
            select: { createdAt: true, sources: { select: { url: true, createdAt: true } } },
          },
        },
      }),
    ]);
    const sources = lecturesDesSources(historique.map((mesure) => mesure.revisions));
    const derniereLecture = sources.reduce<Date | null>(
      (max, s) => (!max || s.createdAt > max ? s.createdAt : max),
      null
    );

    const registre = CANDIDATS_SOURCES_PROGRAMME[slug];
    if (!registre || options.sansReseau) {
      audits.push({
        slug,
        nom: fullName,
        mesuresPubliees,
        mesuresEnAttente,
        derniereLecture,
        sites: registre
          ? registre.map((s) => ({ origine: s.origine, pagesLues: 0, erreur: "non lu" }))
          : null,
        pages: [],
      });
      continue;
    }

    const sites: NonNullable<AuditCandidature["sites"]> = [];
    const toutes: PageSite[] = [];
    for (const site of registre) {
      const { pages, erreur } = await lirePagesSite(site);
      sites.push({ origine: site.origine, pagesLues: pages.length, erreur });
      toutes.push(...pages);
    }
    audits.push({
      slug,
      nom: fullName,
      mesuresPubliees,
      mesuresEnAttente,
      derniereLecture,
      sites,
      // No measure yet: every page is to read. Otherwise only what moved since our last reading.
      pages: pagesARelire(
        toutes,
        sources,
        mesuresPubliees + mesuresEnAttente > 0 ? derniereLecture : null
      ),
    });
  }
  return audits;
}
