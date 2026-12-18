import { load } from "cheerio";
import { CCOMPTES_ORIGIN, publicationUrl } from "../../src/lib/api/ccomptes";
import {
  parseDocumentRapportCrc,
  parseTitreRapportCrc,
} from "../../src/lib/territoires/rapports-crc";
import { courtNotice, type CourtNotice } from "../../src/lib/budget/court-register";

const clean = (s: string) => s.replace(/\s+/gu, " ").trim();
export function indexLinks(html: string) {
  const $ = load(html);
  return $(".search-list-results .search-result > a[href]")
    .toArray()
    .flatMap((el) => {
      const url = publicationUrl(new URL($(el).attr("href")!, CCOMPTES_ORIGIN).href);
      return url ? [url] : [];
    });
}
export function hasNextIndexPage(html: string) {
  return load(html)('a[rel~="next"]').length > 0;
}
function attachment(raw: string | undefined) {
  if (!raw) return null;
  const url = new URL(raw, CCOMPTES_ORIGIN);
  return url.origin === CCOMPTES_ORIGIN &&
    !url.username &&
    !url.password &&
    url.pathname.startsWith("/sites/default/files/")
    ? url.href
    : null;
}

// A deficit is identified only in the chamber's affirmative finding, in the stated year's accounts.
const deficit =
  /(?:^|[.!?]\s+)La chambre constate(?:, après vérification de la sincérité des restes à réaliser,)? que le résultat du compte administratif de (\d{4}) [^.!?]{1,220}? est un déficit de ((?:\d{1,3}(?: \d{3})+|\d+)(?:,\d{1,2})?) euros?\.(?=\s|$)/giu;
export function confirmedDeficit(
  paragraphs: string[],
  url: string
): CourtNotice["findings"][number] | null {
  const matches = paragraphs.flatMap((p) => Array.from(p.matchAll(deficit)));
  if (matches.length !== 1) return null;
  const match = matches[0]!;
  const euros = Number(match[2]!.replaceAll(" ", "").replace(",", "."));
  return euros > 0
    ? {
        type: "Déficit constaté",
        euros,
        evidence: url,
        detail: "Résultat du compte administratif de " + match[1] + " arrêté par la chambre.",
      }
    : null;
}
export function readPublication(
  html: string,
  url: string,
  checked: string
): { notice: CourtNotice; review: boolean } {
  const $ = load(html);
  const title = clean($("h1.publication-title").first().text());
  if (!title || publicationUrl($('link[rel="canonical"]').attr("href") ?? "") !== url)
    throw new Error("Fiche ou adresse canonique inattendue : " + url);
  const date = $(".left-side-elements time[datetime]").first().attr("datetime");
  const publisher = clean($(".left-side-elements .title-hover").first().text());
  $("br").replaceWith(" ");
  const paragraphs = $(
    ".publication-teaser-content .teaser-text p, .publication-teaser-content .body-text p"
  )
    .toArray()
    .map((el) => clean($(el).text()));
  const labels = $("a[data-document]")
    .toArray()
    .map((el) => ({
      label: clean($(el).attr("data-document") ?? ""),
      url: attachment($(el).attr("href")),
    }));
  const knownKind = parseDocumentRapportCrc(html);
  const kind = labels.some((a) => /^arrêt(?:\s|$)/iu.test(a.label))
    ? "Arrêt"
    : knownKind === "AVIS_BUDGETAIRE"
      ? "Avis budgétaire"
      : knownKind === "RAPPORT_OBSERVATIONS_DEFINITIVES"
        ? "Observations définitives"
        : "Autre publication";
  const body = parseTitreRapportCrc(title).collectivite?.libelle ?? title;
  const deficit = kind === "Avis budgétaire" ? confirmedDeficit(paragraphs, url) : null;
  // Only complete sentences from the chamber's own summary. Do not assign a finding to an individual.
  const sentences = paragraphs.flatMap((p) =>
    Array.from(new Intl.Segmenter("fr", { granularity: "sentence" }).segment(p), (s) =>
      s.segment.trim()
    )
  );
  const recommendations = Array.from(
    new Set(
      sentences.filter(
        (s) =>
          s.length <= 380 &&
          /^(?:La chambre|La Cour) (?:recommande (?:à|au|aux|de|que)|invite (?:la|le|les|l[’'])|formule (?:une?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|\d+) recommandations?\b)/u.test(
            s
          ) &&
          !/[.!?][A-ZÀ-Ü]/u.test(s) &&
          /[.!]$/u.test(s)
      )
    )
  ).slice(0, 2);
  const notice = courtNotice.parse({
    url,
    title,
    publisher,
    date,
    checked,
    body,
    kind,
    recommendations,
    findings: deficit ? [deficit] : [],
    documents: [...new Set(labels.flatMap((a) => (a.url ? [a.url] : [])))],
    response: labels.find((a) => /^réponses?(?:\s|$)/iu.test(a.label) && a.url)?.url ?? null,
  });
  return {
    notice,
    review: paragraphs.some((p) => /\bpréjudices?\b|\bindus?\b/iu.test(p)),
  };
}
