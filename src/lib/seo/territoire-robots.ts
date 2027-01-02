import type { Metadata } from "next";
import { CONSEIL_PAGE_MIN_POPULATION } from "@/config/conseil-municipal";
import { COMPTES_ABSENCES } from "@/config/territoire-comptes";
import type { RepereTerritoryKind } from "@/config/territoire-reperes";
import { COMMUNE_MIN_POPULATION } from "./commune-robots";

const NOINDEX_FOLLOW = { index: false, follow: true } as const;

/**
 * Population floor for indexing a Territoires commune page. Same figure as the municipales
 * threshold, imported rather than repeated so the two cannot drift apart silently.
 *
 * The reason is NOT the ballot: since the 2026 municipales the list ballot applies below
 * 1,000 inhabitants too, so panachage no longer separates small communes. This is an editorial
 * trade-off: the index is limited to the communes whose page carries the most material
 * (detailed list results, larger councils), and every other commune page stays reachable and
 * crawlable through `noindex,follow`.
 */
export const TERRITOIRE_COMMUNE_MIN_POPULATION = COMMUNE_MIN_POPULATION;

export interface TerritoireCommuneIndexSignals {
  population: number | null | undefined;
  /** True only when exactly one current mayor is recorded and that profile is public. */
  maireEtabli: boolean;
}

/**
 * Indexable when the population is known and at least the floor, AND a public mayor is
 * established. Unknown population is noindex,follow: unlike the municipales page, this one is
 * not presumed rich, and nothing measured says it is. Shared by the page metadata, the sitemap
 * and the tests (AGENTS.md §5, single source of truth).
 */
export function isIndexableTerritoireCommune(signals: TerritoireCommuneIndexSignals): boolean {
  if (signals.population == null) return false;
  return signals.population >= TERRITOIRE_COMMUNE_MIN_POPULATION && signals.maireEtabli;
}

/**
 * Budget sub-pages (/territoires/.../budget, lot C), decided on 2026-11-22 on production counts
 * after publication: 10 218 pages, 10 099 of them communes. The 101 departments and 18 regions
 * are indexable: few, each the accounts of a distinct collectivity. The communes stay
 * noindex,follow: one series template repeated on 10 000 pages is the near-duplicate case the
 * doctrine warns about (AGENTS.md §5). A department or region whose page only says why it has no
 * accounts of its own (single collectivity, Mayotte) is thin and stays out too. The sitemap reads
 * this predicate.
 */
export function isIndexableTerritoireBudget(scale: RepereTerritoryKind, code: string): boolean {
  return scale !== "COM" && !(code in COMPTES_ABSENCES[scale]);
}

/** `robots` fragment for a /budget sub-page: {} when indexable, noindex,follow otherwise. */
export function territoireBudgetRobotsMetadata(
  scale: RepereTerritoryKind,
  code: string
): Pick<Metadata, "robots"> {
  return isIndexableTerritoireBudget(scale, code) ? {} : { robots: NOINDEX_FOLLOW };
}

/**
 * Intercommunality pages (lot D), decided on 2026-11-30 on production counts: 1 263 pages, 1 251
 * with a communautaire council in the national register (median 22 communes, 45 named members).
 * Those are indexable. The other 12 (the 11 EPT of the Grand Paris among them) list their
 * communes only and stay noindex,follow. No body has a single commune, so none repeats a commune
 * page. The sitemap mirrors this predicate in SQL.
 */
export function isIndexableTerritoireIntercommunalite(signals: {
  conseilEtabli: boolean;
}): boolean {
  return signals.conseilEtabli;
}

export function territoireIntercommunaliteRobotsMetadata(signals: {
  conseilEtabli: boolean;
}): Pick<Metadata, "robots"> {
  return isIndexableTerritoireIntercommunalite(signals) ? {} : { robots: NOINDEX_FOLLOW };
}

/**
 * Accounts of an intercommunality (/budget): one series template on some 1 260 pages, the case
 * the communes' /budget already stays out of the index for (isIndexableTerritoireBudget).
 */
export const TERRITOIRE_INTERCOMMUNALITE_BUDGET_ROBOTS: Pick<Metadata, "robots"> = {
  robots: NOINDEX_FOLLOW,
};

/**
 * Canton pages (lot D), decided on 2026-11-30 on production counts: 2 028 pages, all with 2021
 * results, 2 027 with at least one councillor in the register. Indexable when both are there.
 * The 38 cantons made of one whole commune repeat its departmental results but carry the
 * councillors in office, which the commune page does not: they stay in.
 */
export function isIndexableTerritoireCanton(signals: {
  conseillers: number;
  resultats: boolean;
}): boolean {
  return signals.conseillers > 0 && signals.resultats;
}

export function territoireCantonRobotsMetadata(signals: {
  conseillers: number;
  resultats: boolean;
}): Pick<Metadata, "robots"> {
  return isIndexableTerritoireCanton(signals) ? {} : { robots: NOINDEX_FOLLOW };
}

/** `robots` fragment for a Territoires commune page: {} when indexable, noindex,follow otherwise. */
export function territoireCommuneRobotsMetadata(
  signals: TerritoireCommuneIndexSignals
): Pick<Metadata, "robots"> {
  return isIndexableTerritoireCommune(signals) ? {} : { robots: NOINDEX_FOLLOW };
}

/**
 * Page « conseil municipal » of a commune (trial of 2027-01-01). It exists from 10 000
 * inhabitants, but without a published document it repeats the council list of the commune page:
 * thin, so noindex,follow. It becomes indexable with its first reviewed document, and only when
 * the commune page itself is. The sitemap mirrors this predicate in SQL.
 */
export function isIndexableConseilMunicipal(
  signals: TerritoireCommuneIndexSignals & { documentsPublies: number }
): boolean {
  return (
    isIndexableTerritoireCommune(signals) &&
    (signals.population ?? 0) >= CONSEIL_PAGE_MIN_POPULATION &&
    signals.documentsPublies > 0
  );
}

export function conseilMunicipalRobotsMetadata(
  signals: TerritoireCommuneIndexSignals & { documentsPublies: number }
): Pick<Metadata, "robots"> {
  return isIndexableConseilMunicipal(signals) ? {} : { robots: NOINDEX_FOLLOW };
}
