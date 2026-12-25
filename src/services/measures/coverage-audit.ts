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
import { HTTPClient } from "@/lib/api/http-client";
import { db } from "@/lib/db";
import {
  estPageDeContenu,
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

const http = new HTTPClient({
  timeout: 20_000,
  retries: 1,
  rateLimitMs: 250,
  sourceName: "audit couverture mesures",
});

async function lireTexte(url: string): Promise<string | null> {
  try {
    return (await http.getText(url, { skipCache: true })).data;
  } catch {
    return null;
  }
}

const memeSite = (url: string, origine: string) => {
  try {
    const hote = (u: string) => new URL(u).hostname.replace(/^www\./, "");
    return hote(url) === hote(origine);
  } catch {
    return false;
  }
};

/** Every content page a site declares (sitemaps) or links from its entry pages. */
export async function lirePagesSite(
  site: SiteProgramme
): Promise<{ pages: PageSite[]; erreur: string | null }> {
  const robots = await lireTexte(`${site.origine}/robots.txt`);
  let aLire = [...(site.sitemaps ?? []), ...(robots ? sitemapsDeRobots(robots) : [])];
  if (aLire.length === 0) aLire = SITEMAPS_USUELS.map((chemin) => `${site.origine}${chemin}`);

  const pages = new Map<string, PageSite>();
  const lus = new Set<string>();
  while (aLire.length > 0 && lus.size < MAX_SITEMAPS_PAR_SITE && pages.size < MAX_PAGES_PAR_SITE) {
    const sitemap = aLire.shift()!;
    if (lus.has(sitemap) || sitemap.endsWith(".gz")) continue;
    lus.add(sitemap);
    const xml = await lireTexte(sitemap);
    if (!xml) continue;
    const contenu = lireSitemap(xml);
    aLire.push(...contenu.sitemaps);
    for (const page of contenu.pages) {
      if (!pages.has(page.url)) pages.set(page.url, page);
    }
  }

  for (const entree of site.pages ?? [`${site.origine}/`]) {
    const html = await lireTexte(entree);
    if (!html) continue;
    for (const url of liensInternes(html, entree)) {
      const connue = pages.get(url);
      pages.set(url, connue ? { ...connue, lien: true } : { url, lastmod: null, lien: true });
    }
  }

  const retenues = [...pages.values()].filter(
    (page) =>
      memeSite(page.url, site.origine) && estPageDeContenu(page.url, site.inclure, site.contient)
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
  // About forty declared candidacies in December 2026: one row each.
  const candidatures = await db.candidacy.findMany({
    where: {
      election: { slug: ELECTION_SLUG },
      status: { in: ["DECLARE", "OFFICIAL"] },
      ...(options.candidat ? { politician: { slug: options.candidat } } : {}),
    },
    select: { id: true, politician: { select: { slug: true, fullName: true } } },
  });

  const audits: AuditCandidature[] = [];
  for (const candidature of candidatures) {
    if (!candidature.politician) continue;
    const { slug, fullName } = candidature.politician;
    const [mesuresPubliees, mesuresEnAttente, sources] = await Promise.all([
      db.measure.count({
        where: {
          candidacyId: candidature.id,
          publishedRevisionId: { not: null },
          withdrawnAt: null,
        },
      }),
      db.measure.count({ where: { candidacyId: candidature.id, publishedRevisionId: null } }),
      // Every source of every revision, rejected ones included: a page read and refused is a
      // page read. Bounded by the candidacy's corpus (largest on 2026-12-25: about 3,000 rows).
      db.measureSource.findMany({
        where: { measureRevision: { measure: { candidacyId: candidature.id } } },
        select: { url: true, createdAt: true },
      }),
    ]);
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
