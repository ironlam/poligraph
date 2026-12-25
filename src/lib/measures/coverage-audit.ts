/**
 * Pure helpers of the measure coverage audit (`npm run measures:audit-coverage`).
 *
 * The audit answers one question per candidacy: which pages of the candidate's official sites
 * were never used as a measure source, and which were changed after we last used them. It never
 * decides what a measure is: it lists pages to read, in the order a reader should open them.
 * Method: docs/editorial/import-mesures-methode.md.
 */

/** One page of an official site, as its sitemap or its links describe it. */
export interface PageSite {
  url: string;
  /** ISO date or datetime from the sitemap, when the site gives one. */
  lastmod: string | null;
  /** Linked from an entry page (home page, programme page): current, even without a date. */
  lien?: boolean;
}

/** One source already recorded for the candidacy, whatever the state of its revision. */
export interface SourceConnue {
  url: string;
  /** When the source row was written: the date of our last reading of that page. */
  createdAt: Date;
}

export type EtatPage = "JAMAIS_UTILISEE" | "MODIFIEE_DEPUIS";

export interface PageAuditee extends PageSite {
  etat: EtatPage;
  /** Last time this page fed a source, for MODIFIEE_DEPUIS only. */
  derniereLecture: Date | null;
}

/** One revision of a measure with its sources, as stored. */
export interface RevisionSources {
  createdAt: Date;
  sources: readonly { url: string; createdAt: Date }[];
}

/**
 * Readings of pages, from the revisions of the candidacy's measures. A new revision copies the
 * sources of the previous one into fresh rows (context regeneration, wording fix) without
 * anyone opening the page again, so only the first appearance of an address in a measure's
 * history counts as a reading. Revisions are taken in creation order whatever order they come in.
 */
export function lecturesDesSources(
  mesures: readonly (readonly RevisionSources[])[]
): SourceConnue[] {
  const lectures: SourceConnue[] = [];
  for (const revisions of mesures) {
    const vues = new Set<string>();
    const ordre = [...revisions].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    for (const revision of ordre) {
      for (const source of revision.sources) {
        const cle = normaliserUrlSource(source.url) ?? source.url;
        if (vues.has(cle)) continue;
        vues.add(cle);
        lectures.push({ url: source.url, createdAt: source.createdAt });
      }
    }
  }
  return lectures;
}

/** Tracking parameters that never change what a page says. */
const PARAMETRES_SUIVI = /^(utm_[a-z]+|fbclid|gclid|mc_[a-z]+|ref|xtor)$/i;

/**
 * Comparable form of an address: https, host without `www.`, no fragment, no tracking
 * parameter, no trailing slash. Two spellings of one page meet; two pages never do. Null when
 * the text is not an http(s) address.
 */
export function normaliserUrlSource(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const hote = url.hostname.toLowerCase().replace(/^www\./, "");
  const params = [...url.searchParams.entries()]
    .filter(([cle]) => !PARAMETRES_SUIVI.test(cle))
    .sort(([a], [b]) => a.localeCompare(b));
  const query = params.length ? `?${new URLSearchParams(params).toString()}` : "";
  let chemin = url.pathname.replace(/\/+$/, "");
  try {
    chemin = decodeURI(chemin);
  } catch {
    // A malformed escape stays as written: still comparable with itself.
  }
  return `https://${hote}${chemin}${query}`;
}

const ENTITES_XML: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
};

function decoderXml(texte: string): string {
  return texte.replace(/&(amp|lt|gt|quot|apos);/g, (entite) => ENTITES_XML[entite] ?? entite);
}

/**
 * Reads a sitemap or a sitemap index. A `<sitemap>` entry is another sitemap to read, a `<url>`
 * entry is a page. Tolerant on purpose: campaign sites ship hand-made XML, and a regular
 * expression over `<loc>` survives namespaces and stray whitespace that a strict parser rejects.
 */
export function lireSitemap(xml: string): { pages: PageSite[]; sitemaps: string[] } {
  const pages: PageSite[] = [];
  const sitemaps: string[] = [];
  const bloc = /<(url|sitemap)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  for (const [, type, contenu] of xml.matchAll(bloc)) {
    const loc = /<loc>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/loc>/i.exec(contenu ?? "")?.[1];
    if (!loc) continue;
    const url = decoderXml(loc.trim());
    if (type?.toLowerCase() === "sitemap") {
      sitemaps.push(url);
      continue;
    }
    const lastmod = /<lastmod>\s*([^<\s]+)\s*<\/lastmod>/i.exec(contenu ?? "")?.[1] ?? null;
    pages.push({ url, lastmod });
  }
  return { pages, sitemaps };
}

/** Sitemap addresses a robots.txt declares, in its order. */
export function sitemapsDeRobots(robots: string): string[] {
  return [...robots.matchAll(/^\s*sitemap\s*:\s*(\S+)/gim)].map(([, url]) => url!);
}

/**
 * Same-host links of an HTML page (pages and PDFs), for a site with no sitemap. Assets,
 * anchors and mail links are dropped; a link to another host is never followed.
 */
export function liensInternes(html: string, adressePage: string): string[] {
  let base: URL;
  try {
    base = new URL(adressePage);
  } catch {
    return [];
  }
  const hoteBase = base.hostname.replace(/^www\./, "");
  const vus = new Set<string>();
  for (const [, href] of html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"'#][^"']*)["']/gi)) {
    let cible: URL;
    try {
      cible = new URL(decoderXml(href!), base);
    } catch {
      continue;
    }
    if (cible.protocol !== "https:" && cible.protocol !== "http:") continue;
    if (cible.hostname.replace(/^www\./, "") !== hoteBase) continue;
    if (/\.(png|jpe?g|gif|svg|webp|ico|css|js|mp3|zip)$/i.test(cible.pathname)) continue;
    cible.hash = "";
    vus.add(cible.toString());
  }
  return [...vus];
}

/**
 * Paths that never carry a proposal: legal pages, forms, taxonomies, media attachments. Kept
 * short and generic: the same filter applies to every site, so it never favours one campaign.
 */
const CHEMINS_HORS_CONTENU =
  /\/(mentions-legales|politique-de-confidentialite|confidentialite|cookies|cgu|cgv|accessibilite|contact|nous-contacter|contacts-utiles|don|faire-un-don|adherer|devenir-benevole|boutique|panier|recherche|event|events|evenement|evenements|agenda|search|connexion|login|tag|tags|category|categorie|author|auteur|attachment|wp-content\/uploads\/.+\.(?:png|jpe?g|webp|gif))(\/|$)/i;

/**
 * True when a page may carry proposals. `inclure` narrows a party site to the sections that
 * speak for the candidate: when given, the path must start with one of its prefixes. `contient`
 * narrows it to the addresses that name the candidate: the path must contain one of its words.
 */
export function estPageDeContenu(
  url: string,
  inclure?: readonly string[],
  contient?: readonly string[]
): boolean {
  let chemin: string;
  try {
    chemin = new URL(url).pathname;
  } catch {
    return false;
  }
  if (CHEMINS_HORS_CONTENU.test(chemin)) return false;
  if (inclure?.length && !inclure.some((prefixe) => chemin.startsWith(prefixe))) return false;
  const bas = chemin.toLowerCase();
  if (contient?.length && !contient.some((mot) => bas.includes(mot.toLowerCase()))) return false;
  return true;
}

/**
 * Pages to read for one candidacy, newest first. A page never used is listed whatever its
 * date when `depuis` is null (a candidacy with no measure: everything is to read), and from
 * `depuis` on otherwise. Past that date, an undated page is kept only when an entry page links
 * it: a sitemap without dates would otherwise list a whole archive on every run. A page already
 * used is listed only when its `lastmod` is later than our last reading of it.
 */
export function pagesARelire(
  pages: readonly PageSite[],
  sources: readonly SourceConnue[],
  depuis: Date | null
): PageAuditee[] {
  const derniereLecture = new Map<string, Date>();
  for (const source of sources) {
    const cle = normaliserUrlSource(source.url);
    if (!cle) continue;
    const connue = derniereLecture.get(cle);
    if (!connue || connue < source.createdAt) derniereLecture.set(cle, source.createdAt);
  }

  const resultat = new Map<string, PageAuditee>();
  for (const page of pages) {
    const cle = normaliserUrlSource(page.url);
    if (!cle || resultat.has(cle)) continue;
    const modifiee = page.lastmod ? new Date(page.lastmod) : null;
    const dateValide = modifiee && !Number.isNaN(modifiee.getTime()) ? modifiee : null;
    const lue = derniereLecture.get(cle);
    if (lue) {
      if (dateValide && dateValide > lue) {
        resultat.set(cle, { ...page, etat: "MODIFIEE_DEPUIS", derniereLecture: lue });
      }
      continue;
    }
    if (depuis && (dateValide ? dateValide < depuis : !page.lien)) continue;
    resultat.set(cle, { ...page, etat: "JAMAIS_UTILISEE", derniereLecture: null });
  }

  return [...resultat.values()].sort((a, b) => (b.lastmod ?? "").localeCompare(a.lastmod ?? ""));
}

/** Audit of one candidacy, ready to print. */
export interface AuditCandidature {
  slug: string;
  nom: string;
  mesuresPubliees: number;
  mesuresEnAttente: number;
  /** Most recent source row written for the candidacy: our last reading of anything. */
  derniereLecture: Date | null;
  /** Null when the register names no site for the candidate. */
  sites: { origine: string; pagesLues: number; erreur: string | null }[] | null;
  pages: PageAuditee[];
}

/** Lines printed per candidacy; the rest is counted, never silently dropped. */
export const PAGES_AFFICHEES_PAR_CANDIDATURE = 40;

const jour = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : "jamais");

/**
 * Markdown report: one summary table, then one section per candidacy with something to read.
 * Candidacies are ordered by the number of pages to read, then by how long ago we last read
 * anything, so the largest gap comes first.
 */
export function formaterRapportCouverture(
  audits: readonly AuditCandidature[],
  genereLe: Date,
  limite: number = PAGES_AFFICHEES_PAR_CANDIDATURE
) {
  const ordre = [...audits].sort(
    (a, b) =>
      b.pages.length - a.pages.length ||
      (a.derniereLecture?.getTime() ?? 0) - (b.derniereLecture?.getTime() ?? 0)
  );
  const lignes = [
    `# Couverture des mesures, audit du ${jour(genereLe)}`,
    "",
    "Pages des sites officiels jamais utilisées comme source, ou modifiées après notre dernière lecture.",
    "Une page listée est une page à lire, pas une mesure : méthode dans docs/editorial/import-mesures-methode.md.",
    "",
    "| Candidature | Publiées | En attente | Dernière lecture | Jamais utilisées | Modifiées depuis | Sites |",
    "| --- | ---: | ---: | --- | ---: | ---: | --- |",
  ];
  for (const audit of ordre) {
    const jamais = audit.pages.filter((p) => p.etat === "JAMAIS_UTILISEE").length;
    const modifiees = audit.pages.length - jamais;
    const sites =
      audit.sites === null
        ? "aucun site enregistré"
        : audit.sites
            .map((s) => `${new URL(s.origine).hostname}${s.erreur ? ` (${s.erreur})` : ""}`)
            .join(", ");
    lignes.push(
      `| ${audit.nom} | ${audit.mesuresPubliees} | ${audit.mesuresEnAttente} | ${jour(audit.derniereLecture)} | ${jamais} | ${modifiees} | ${sites} |`
    );
  }
  for (const audit of ordre) {
    if (audit.pages.length === 0) continue;
    lignes.push("", `## ${audit.nom} (${audit.slug})`, "");
    for (const page of audit.pages.slice(0, limite)) {
      const date = page.lastmod ? page.lastmod.slice(0, 10) : "sans date";
      const etat =
        page.etat === "MODIFIEE_DEPUIS"
          ? `modifiée depuis la lecture du ${jour(page.derniereLecture)}`
          : "jamais utilisée";
      lignes.push(`- ${date}, ${etat} : ${page.url}`);
    }
    const reste = audit.pages.length - limite;
    if (reste > 0) lignes.push(`- et ${reste} autres pages (option --candidat pour tout voir)`);
  }
  return `${lignes.join("\n")}\n`;
}
