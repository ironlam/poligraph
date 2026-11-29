import type { CommuneDossier, MunicipalesBlock, SourceRef } from "@/lib/data/territoires";
import type { PresidentielleCommuneBlock } from "@/lib/data/territoires-presidentielle";
import type { ScrutinAgregeBlock } from "@/lib/data/territoires-scrutins";
import { deCanton } from "@/lib/territoires/canton-nom";
import { territoireCantonPath } from "@/lib/territoires/paths";

/**
 * Elections of a commune flattened into one shape, shared by the compact section of the commune
 * page and by the dedicated page (#1052). Pure: no data access, no rendering.
 *
 * Only the scrutins the base holds for a commune exist here. A type without data is absent from
 * the list, never a zero or an empty row.
 */

export type ScrutinType =
  | "MUNICIPALES"
  | "PRESIDENTIELLE"
  | "LEGISLATIVES"
  | "EUROPEENNES"
  | "REGIONALES"
  | "DEPARTEMENTALES";

/** Also the order of the types on the elections page. */
export const SCRUTIN_TYPE_LABELS: Record<ScrutinType, string> = {
  MUNICIPALES: "Municipales",
  PRESIDENTIELLE: "Présidentielle",
  LEGISLATIVES: "Législatives",
  EUROPEENNES: "Européennes",
  REGIONALES: "Régionales",
  DEPARTEMENTALES: "Départementales",
};

export interface ScrutinRow {
  key: string;
  label: string;
  /** Second line under the label (head of list), null when there is none. */
  detail: string | null;
  pct: number | null;
  votes: number | null;
  /** Outcome stated by the source ("élue au 1er tour"), null when none. */
  status: string | null;
}

export interface ScrutinTourSource {
  label: string;
  url: string | null;
  /** Publication date of this round's dataset, null when the source does not say. */
  publishedAt: string | null;
}

export interface ScrutinTour {
  round: 1 | 2;
  date: string | null;
  /** Dataset of this round when it has its own, so each figure links to the file it comes from. */
  source: ScrutinTourSource | null;
  participationRate: number | null;
  registeredVoters: number | null;
  actualVoters: number | null;
  validVotes: number | null;
  /** Sorted by share, descending. */
  rows: ScrutinRow[];
}

export interface CommuneScrutin {
  type: ScrutinType;
  slug: string;
  title: string;
  /** Date of the first round, null when unknown. Orders the list. */
  date: string | null;
  /** What a row is called in "Autres ... (n)": lists for the municipales, candidates otherwise. */
  rowsNoun: "listes" | "candidats" | "binômes";
  /** Sentences shown above the source, written by template (nuance, shared commune). */
  notes?: string[];
  /** Round 1 then round 2, only the rounds with at least one row. */
  tours: ScrutinTour[];
  source: SourceRef;
  /** Import date when the source records it, null otherwise. */
  importedAt: string | null;
  /** Separate file the "élu" statuses come from, when they do not come from the result files. */
  electedSource: { label: string; url: string } | null;
  /** Where the results of this ballot continue on the site. */
  resultsHref: string;
  /** Says what the link leads to: the commune's lists, or the national page of the election. */
  resultsLabel: string;
  /** Pages of the cantons the commune votes in (departmental only). */
  perimetreLinks?: Array<{ label: string; href: string }>;
}

function municipales(block: MunicipalesBlock | null, inseeCode: string): CommuneScrutin | null {
  if (!block || block.state !== "DISPONIBLE") return null;
  const tours = ([1, 2] as const).flatMap((round): ScrutinTour[] => {
    const rows = block.listes
      .map((l, i) => ({
        pct: round === 1 ? l.round1Pct : l.round2Pct,
        row: {
          key: `${l.listName ?? l.teteDeListe.name}-${i}`,
          label: l.listName ?? `Liste de ${l.teteDeListe.name}`,
          detail: l.listName ? `tête de liste ${l.teteDeListe.name}` : null,
          status:
            round === 1 && l.electionAuPremierTour === "ELUE"
              ? "élue au 1er tour"
              : round === 2 && l.elueAuSecondTour
                ? "élue au 2d tour"
                : null,
        },
      }))
      .filter((r) => r.pct != null)
      .sort((a, b) => (b.pct as number) - (a.pct as number))
      .map((r) => ({ ...r.row, pct: r.pct, votes: null }));
    if (rows.length === 0) return [];
    const part = block.participation.find((p) => p.round === round);
    return [
      {
        round,
        date: round === 1 ? block.round1Date : block.round2Date,
        // The linked dataset is the first-round file. The second-round file is not referenced
        // anywhere in the base, so round 2 names the producer without a link rather than a wrong one.
        source: {
          label: block.source.label,
          url: round === 1 ? block.source.url : null,
          publishedAt: null,
        },
        participationRate: part?.participationRate ?? null,
        registeredVoters: part?.registeredVoters ?? null,
        actualVoters: part?.actualVoters ?? null,
        validVotes: part?.validVotes ?? null,
        rows,
      },
    ];
  });
  if (tours.length === 0) return null;
  return {
    type: "MUNICIPALES",
    slug: block.electionSlug,
    title: "Municipales 2026",
    date: block.round1Date,
    rowsNoun: "listes",
    tours,
    source: block.source,
    importedAt: null,
    // Full lists and candidates of this commune, not the national page.
    electedSource: null,
    resultsHref: `/elections/${block.electionSlug}/communes/${inseeCode}`,
    resultsLabel: "Résultats complets",
  };
}

function sourceOfRound(block: PresidentielleCommuneBlock, round: 1 | 2): ScrutinTourSource | null {
  const s = block.sources.find((x) => x.round === round);
  return s ? { label: s.label, url: s.url, publishedAt: s.publishedAt } : null;
}

function presidentielle(block: PresidentielleCommuneBlock): CommuneScrutin | null {
  const tours = block.tours
    .filter((t) => t.candidats.length > 0)
    .map(
      (t): ScrutinTour => ({
        round: t.round,
        date: t.date,
        source: sourceOfRound(block, t.round),
        participationRate: t.participationRate,
        registeredVoters: t.registeredVoters,
        actualVoters: t.actualVoters,
        validVotes: t.validVotes,
        rows: t.candidats.map((c) => ({
          key: c.name,
          label: c.name,
          detail: null,
          pct: c.pct,
          votes: c.votes,
          status: null,
        })),
      })
    );
  if (tours.length === 0) return null;
  return {
    type: "PRESIDENTIELLE",
    slug: block.electionSlug,
    title: block.title,
    date: block.round1Date,
    rowsNoun: "candidats",
    tours,
    source: {
      label: block.sources[0]?.label ?? "ministère de l'Intérieur",
      url: block.sources[0]?.url ?? null,
    },
    importedAt: block.importedAt,
    electedSource: null,
    resultsHref: `/elections/${block.electionSlug}`,
    resultsLabel: "Résultats nationaux de cette élection",
  };
}

/** Said under every block that shows a nuance (Territoires v2, D23). */
export const NUANCE_NOTE =
  "Le code qui suit chaque nom est la nuance attribuée par le ministère de l'Intérieur : les candidats ne la choisissent pas.";

/** "2ème circonscription (Finistère)" -> "2ème circonscription": the department is the commune's own. */
const sansDepartement = (p: { code: string; name: string | null }): string =>
  (p.name ?? p.code).replace(/\s*\([^()]*\)$/, "");

const enumerer = (noms: string[]): string =>
  noms.length <= 1 ? (noms[0] ?? "") : `${noms.slice(0, -1).join(", ")} et ${noms.at(-1)}`;

/**
 * A commune lying across several constituencies or cantons: the results add up all its polling
 * stations, each candidate stood in one part only, and no elected member follows from the commune.
 */
export function noteCommunePartagee(
  type: ScrutinType,
  perimetres: Array<{ code: string; name: string | null }>
): string | null {
  if (perimetres.length < 2) return null;
  const noms = perimetres.map(sansDepartement);
  if (type === "LEGISLATIVES") {
    return `La commune s'étend sur ${perimetres.length} circonscriptions : ${enumerer(noms)}. Ces résultats additionnent tous ses bureaux de vote ; chaque candidat ne se présentait que dans une circonscription, et aucun député n'est rattaché à la commune sur cette seule base.`;
  }
  if (type === "DEPARTEMENTALES") {
    return `La commune s'étend sur ${perimetres.length} cantons : ${enumerer(noms)}. Ces résultats additionnent tous ses bureaux de vote ; chaque binôme ne se présentait que dans un canton, et aucun conseiller départemental n'est rattaché à la commune sur cette seule base.`;
  }
  return null;
}

const TYPE_AGREGE: Partial<Record<ScrutinAgregeBlock["type"], ScrutinType>> = {
  LEGISLATIVES: "LEGISLATIVES",
  EUROPEENNES: "EUROPEENNES",
  REGIONALES: "REGIONALES",
  DEPARTEMENTALES: "DEPARTEMENTALES",
};

/** Legislative and European 2024, regional and departmental 2021 (Territoires v2, lot D). */
export function scrutinAgrege(block: ScrutinAgregeBlock): CommuneScrutin | null {
  const type = TYPE_AGREGE[block.type];
  if (!type) return null;
  const partagee = block.perimetres.length > 1;
  const tours = block.tours
    .filter((t) => t.candidats.length > 0)
    .map(
      (t): ScrutinTour => ({
        round: t.round,
        date: t.date,
        source: null,
        participationRate: t.participationRate,
        registeredVoters: t.registeredVoters,
        actualVoters: t.actualVoters,
        validVotes: t.validVotes,
        rows: t.candidats.map((c, i) => ({
          key: `${c.name}-${c.perimetre?.code ?? ""}-${i}`,
          label:
            type === "EUROPEENNES"
              ? (c.listName ?? c.name)
              : type === "REGIONALES"
                ? `Liste conduite par ${c.name}`
                : c.name,
          detail:
            [
              c.nuance ? `nuance ${c.nuance}` : null,
              partagee && c.perimetre ? sansDepartement(c.perimetre) : null,
            ]
              .filter((d): d is string => d !== null)
              .join(", ") || null,
          pct: c.pct,
          votes: c.votes,
          status: null,
        })),
      })
    );
  if (tours.length === 0) return null;
  const coupes = block.tours
    .filter((t) => t.candidatsTotal > t.candidats.length)
    .map(
      (t) =>
        `${t.round === 1 ? "1er" : "2d"} tour : seuls les ${t.candidats.length} plus hauts résultats sur ${t.candidatsTotal} sont repris ici.`
    );
  const lus = block.tours.map((t) => t.importedAt).filter((d): d is string => d !== null);
  return {
    type,
    slug: block.electionSlug,
    title: block.title,
    date: block.round1Date,
    rowsNoun:
      type === "DEPARTEMENTALES" ? "binômes" : type === "LEGISLATIVES" ? "candidats" : "listes",
    tours,
    notes: [
      NUANCE_NOTE,
      ...[noteCommunePartagee(type, block.perimetres)].filter((n): n is string => n !== null),
      ...coupes,
    ],
    source: { label: block.source.label, url: block.source.url },
    importedAt: lus.length > 0 ? lus.reduce((a, b) => (a > b ? a : b)) : null,
    electedSource: null,
    resultsHref: `/elections/${block.electionSlug}`,
    resultsLabel: "Résultats nationaux de cette élection",
    ...(type === "DEPARTEMENTALES" && {
      perimetreLinks: block.perimetres.flatMap((p) => {
        const code = p.code.replace(/^CAN-/, "");
        const name = p.name ? sansDepartement(p) : null;
        return name && /^[0-9]{4,5}$/.test(code)
          ? [{ label: `Canton ${deCanton(name)}`, href: territoireCantonPath(code, name) }]
          : [];
      }),
    }),
  };
}

/**
 * One list or one candidate of a past municipal ballot (2020, 2014), as read by the existing
 * per-commune readers. Party labels are deliberately absent from this shape.
 */
export interface HistoricalMunicipalesEntry {
  /** List name, or the candidate's name on a plurinominal ballot (communes under 1,000). */
  label: string;
  isNamedList: boolean;
  candidateName: string;
  round1Pct: number | null;
  round2Pct: number | null;
  isElected: boolean;
}

export interface HistoricalMunicipales {
  inseeCode: string;
  slug: string;
  year: number;
  round1Date: string | null;
  round2Date: string | null;
  /** Result file of each round, null when it cannot be told (unknown commune size). */
  sources: Record<1 | 2, string | null>;
  /**
   * True when the importer names the winning list itself (2014: the list with the most seats).
   * False when the flag only says the head is a councillor (2020): a list then has no status.
   */
  listWinnerKnown: boolean;
  /** File of the elected officials, when the "élu" status is read from it (2020). */
  electedUrl: string | null;
  entries: HistoricalMunicipalesEntry[];
}

/**
 * Past municipal ballot of a commune. No participation: the base holds none per commune for
 * these years, which the page says as "non établi" rather than leaving a gap.
 */
export function historicalMunicipales(input: HistoricalMunicipales): CommuneScrutin | null {
  const label = `data.gouv.fr, résultats des élections municipales ${input.year}`;
  const sourceOf = (round: 1 | 2): ScrutinTourSource => ({
    label,
    url: input.sources[round],
    publishedAt: null,
  });
  const tours = ([1, 2] as const).flatMap((round): ScrutinTour[] => {
    const rows = input.entries
      .map((e, i) => ({
        pct: round === 1 ? e.round1Pct : e.round2Pct,
        row: {
          key: `${e.label}-${i}`,
          label: e.label,
          detail: e.isNamedList ? `tête de liste ${e.candidateName}` : null,
          // An individual candidate is "élu" when the flag says so. A list is "élue" only where
          // the importer names the winning list (2014); in 2020 the flag says the head sits on
          // the council, which losing lists with seats also have. Read on the last round the
          // entry appears in, so a first-round winner of a mixed ballot keeps it.
          status:
            e.isElected && round === (e.round2Pct != null ? 2 : 1)
              ? e.isNamedList
                ? input.listWinnerKnown
                  ? "élue"
                  : null
                : "élu"
              : null,
        },
      }))
      .filter((r) => r.pct != null)
      .sort((a, b) => (b.pct as number) - (a.pct as number))
      .map((r) => ({ ...r.row, pct: r.pct, votes: null }));
    if (rows.length === 0) return [];
    return [
      {
        round,
        date: round === 1 ? input.round1Date : input.round2Date,
        source: sourceOf(round),
        participationRate: null,
        registeredVoters: null,
        actualVoters: null,
        validVotes: null,
        rows,
      },
    ];
  });
  if (tours.length === 0) return null;
  return {
    type: "MUNICIPALES",
    slug: input.slug,
    title: `Municipales ${input.year}`,
    date: input.round1Date,
    rowsNoun: input.entries.some((e) => e.isNamedList) ? "listes" : "candidats",
    tours,
    source: sourceOf(1),
    importedAt: null,
    electedSource: input.electedUrl
      ? {
          label: `data.gouv.fr, élus des élections municipales ${input.year}`,
          url: input.electedUrl,
        }
      : null,
    resultsHref: `/elections/${input.slug}/communes/${input.inseeCode}`,
    resultsLabel: "Résultats complets",
  };
}

/** Every scrutin the commune has results for, most recent first. */
export function communeScrutins(
  elections: CommuneDossier["elections"],
  inseeCode: string,
  historique: CommuneScrutin[] = [],
  agreges: ScrutinAgregeBlock[] = []
): CommuneScrutin[] {
  const all = [
    municipales(elections.municipales2026, inseeCode),
    ...historique,
    ...elections.presidentielles.blocks.map(presidentielle),
    ...agreges.map(scrutinAgrege),
  ].filter((s): s is CommuneScrutin => s !== null);
  return all.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
}

/** The latest scrutin of each type: what the commune page folds into one line per type. */
export function latestScrutinPerType(scrutins: CommuneScrutin[]): CommuneScrutin[] {
  const seen = new Set<ScrutinType>();
  return scrutins.filter((s) => {
    if (seen.has(s.type)) return false;
    seen.add(s.type);
    return true;
  });
}

/** Round shown on the folded line: the last one held, which decides the ballot. */
export function decidingTour(scrutin: CommuneScrutin): ScrutinTour {
  // A scrutin is only built with at least one tour (see municipales() and presidentielle()).
  return scrutin.tours[scrutin.tours.length - 1] as ScrutinTour;
}
