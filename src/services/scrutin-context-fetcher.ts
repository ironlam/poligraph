/**
 * Enriched context fetcher for scrutin citizen impact generation.
 *
 * Gathers context from two sources:
 * 1. LegislativeDossier DB matching (fast, reliable) - extracts law name from scrutin title
 * 2. SourceUrl scraping (slow, optional) - fetches HTML from AN/Senat pages via Readability
 */

import { createSilentJSDOM } from "@/lib/parsing/jsdom-silent";
import { Readability } from "@mozilla/readability";
import { HTTPClient } from "@/lib/api/http-client";

const SCRAPE_MAX_CHARS = 2000;
const SCRAPE_TIMEOUT_MS = 10_000;
const SCRAPE_RATE_LIMIT_MS = 2000;

export interface ScrutinEnrichedContext {
  dossierTitle: string | null;
  dossierSummary: string | null;
  dossierSlug: string | null;
  sourcePageText: string | null;
}

const scrapeClient = new HTTPClient({
  rateLimitMs: SCRAPE_RATE_LIMIT_MS,
  timeout: SCRAPE_TIMEOUT_MS,
  retries: 1,
  headers: {
    Accept: "text/html,application/xhtml+xml",
  },
  sourceName: "Scrutin sourceUrl scraper",
});

/**
 * Fetch enriched context for a scrutin from multiple sources.
 */
export async function fetchScrutinContext(
  title: string,
  sourceUrl: string | null,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  options?: { skipScrape?: boolean; dossierLegislatifId?: string | null }
): Promise<ScrutinEnrichedContext> {
  const result: ScrutinEnrichedContext = {
    dossierTitle: null,
    dossierSummary: null,
    dossierSlug: null,
    sourcePageText: null,
  };

  if (options?.dossierLegislatifId) {
    const dossier = await db.legislativeDossier.findUnique({
      where: { id: options.dossierLegislatifId },
      select: { title: true, summary: true, slug: true },
    });
    if (dossier) {
      result.dossierTitle = dossier.title;
      result.dossierSummary = dossier.summary;
      result.dossierSlug = dossier.slug;
    }
  } else {
    const lawFragment = extractLawFragment(title);
    if (lawFragment) {
      const years = yearsOf(extractFullLawFragment(title) ?? lawFragment);
      const dossier = await findDossierByTitle(db, lawFragment, years);
      if (dossier) {
        result.dossierTitle = dossier.title;
        result.dossierSummary = dossier.summary;
        result.dossierSlug = dossier.slug;
      }
    }
  }

  if (!options?.skipScrape && sourceUrl) {
    result.sourcePageText = await scrapeSourceUrl(sourceUrl);
  }

  return result;
}

/**
 * Extract the law/bill name fragment from a scrutin title.
 */
export function extractLawFragment(title: string): string | null {
  const fragment = extractFullLawFragment(title);
  return fragment && fragment.length > 150 ? fragment.slice(0, 150) : fragment;
}

/** L'intitulé de loi entier : les années se lisent ici, avant la coupe à 150 caractères. */
function extractFullLawFragment(title: string): string | null {
  const patterns = [
    /(?:du |de la |de l['']\s*)((?:projet de loi|proposition de loi|texte)(?:\s+(?:organique|constitutionnel(?:le)?|de finances|de programmation))?\s+(?:relatif|portant|visant|tendant|pour|autorisant|habilitant|de\s).+)/i,
    /(?:l['']\s*ensemble\s+(?:du |de la |de l['']\s*))((?:projet de loi|proposition de loi).+)/i,
    /^((?:projet de loi|proposition de loi)\s+(?:relatif|portant|visant|tendant|pour|de\s).+)/i,
  ];

  for (const pattern of patterns) {
    const match = title.match(pattern);
    if (match?.[1]) {
      return match[1]
        .trim()
        .replace(/\s*\([^)]*\)\s*$/, "")
        .trim();
    }
  }

  return null;
}

/** Années à quatre chiffres citées dans un intitulé, triées et sans doublon. */
function yearsOf(text: string): string[] {
  return [...new Set(text.match(/\b(?:19|20)\d{2}\b/g) ?? [])].sort();
}

function sameYears(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((year, index) => year === right[index]);
}

async function findDossierByTitle(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  fragment: string,
  years: string[]
): Promise<{ title: string; summary: string | null; slug: string | null } | null> {
  const keywords = fragment
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 3)
    .filter(
      (w) =>
        ![
          "projet",
          "proposition",
          "relatif",
          "relatifs",
          "relative",
          "relatives",
          "portant",
          "visant",
          "tendant",
          "pour",
          "dans",
          "avec",
          "article",
          "texte",
          "code",
          "titre",
          "chapitre",
          "lutte",
          "lutter",
          "contre",
          "entre",
          "cette",
          "leurs",
          "toute",
          "tout",
          "plus",
          "aussi",
        ].includes(w)
    )
    .slice(0, 5);

  if (keywords.length === 0) return null;

  const searchKeyword = keywords.sort((a, b) => b.length - a.length)[0]!;

  const dossiers = await db.legislativeDossier.findMany({
    where: {
      // Les années filtrent dès la requête : appliquées après `take`, elles pouvaient écarter les
      // dix candidats lus alors que le bon dossier existait plus loin.
      AND: [searchKeyword, ...years].map((word) => ({
        title: { contains: word, mode: "insensitive" },
      })),
      summary: { not: null },
    },
    select: { title: true, summary: true, slug: true },
    take: 10,
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let bestMatch: any = null;
  let bestScore = 0;
  const minScore = Math.max(2, Math.ceil(keywords.length * 0.5));
  // Un texte annuel (loi de finances, de fin de gestion, de financement de la sécurité sociale)
  // porte le même intitulé chaque année : sans cette garde, le vote de 2026 recevait le dossier
  // de 2024, et l'explication du vote parlait de la mauvaise année. `years` vient de l'intitulé
  // entier, pas du fragment coupé à 150 caractères.

  for (const dossier of dossiers) {
    const titleLower = dossier.title.toLowerCase();
    if (years.length > 0 && !sameYears(years, yearsOf(dossier.title))) continue;
    const score = keywords.filter((kw: string) => titleLower.includes(kw)).length;
    if (score > bestScore && score >= minScore) {
      bestScore = score;
      bestMatch = dossier;
    }
  }

  return bestMatch;
}

async function scrapeSourceUrl(url: string): Promise<string | null> {
  try {
    const response = await scrapeClient.getText(url);
    if (!response.ok || !response.data) return null;

    const dom = createSilentJSDOM(response.data, { url });
    const reader = new Readability(dom.window.document);
    const article = reader.parse();

    if (!article?.textContent || article.textContent.trim().length < 50) {
      return null;
    }

    return article.textContent.replace(/\s+/g, " ").trim().slice(0, SCRAPE_MAX_CHARS);
  } catch {
    return null;
  }
}
