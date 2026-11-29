"use client";

import {
  AFFAIR_STATUS_LABELS,
  CHAMBER_LABELS,
  INVOLVEMENT_LABELS,
  MANDATE_TYPE_LABELS,
} from "@/config/labels";
import { isAccusedInvolvement } from "@/config/certainty";
import { territoireCommunePath, territoireDepartementPath } from "@/lib/territoires/paths";
import type { AffairStatus, Involvement } from "@/generated/prisma";

export interface SearchResultCategory {
  key: string;
  label: string;
  results: Array<{
    href: string;
    primary: string;
    secondary?: string;
    badge?: string;
    badgeColor?: string;
    avatarUrl?: string | null;
    /** Definitive conviction flags, worded as on the profile cards. */
    flags?: ConvictionFlag[];
  }>;
}

export interface ConvictionFlag {
  label: string;
  title: string;
  tone: "probity" | "financing";
}

export interface GlobalSearchResponse {
  politicians: Array<{
    slug: string;
    fullName: string;
    photoUrl: string | null;
    party: string | null;
    partyColor: string | null;
    mandate: string | null;
    /** Optional: older responses did not carry them. */
    hasProbityConviction?: boolean;
    hasPoliticalFinancingConviction?: boolean;
  }>;
  /** "approximate" when only the typo-tolerant pass found people. */
  politicianMatch?: "exact" | "approximate";
  /** The query names a party by its sigle or usual name ("lfi", "en marche"). */
  partyQuery?: boolean;
  /** Links for a recognized intent ("candidats", "programme bardella", "condamnés RN"). */
  shortcuts?: Array<{ label: string; href: string }>;
  parties: Array<{
    slug: string;
    name: string;
    shortName: string;
    color: string | null;
    memberCount: number;
  }>;
  affairs: Array<{
    slug: string;
    title: string;
    status: string;
    involvement: string;
    politicianName: string;
    politicianSlug: string;
  }>;
  scrutins: Array<{
    slug: string | null;
    id: string;
    title: string;
    votingDate: string;
    chamber: string;
  }>;
  factchecks: Array<{
    slug: string;
    title: string;
    source: string;
    verdictRating: string | null;
    publishedAt: string;
    politicianName: string | null;
  }>;
  dossiers: Array<{
    slug: string;
    title: string;
    shortTitle: string | null;
    aliasLabel: string | null;
    status: string;
    filingDate: string | null;
  }>;
  communes: Array<{
    /** INSEE code */
    id: string;
    name: string;
    departmentName: string;
    population: number | null;
  }>;
  /** Matched from the static department list. Optional: older responses did not carry it. */
  departements?: Array<{
    code: string;
    name: string;
    slug: string;
  }>;
}

/**
 * Badge d'un résultat d'affaire : le statut décrit la personne poursuivie, il n'est affiché
 * que lorsque c'est l'élu du résultat ; sinon le badge donne son rôle (témoin, victime...).
 */
export function affairResultBadge(affair: { status: string; involvement: string }): string {
  const involvement = affair.involvement as Involvement;
  if (!isAccusedInvolvement(involvement)) {
    return INVOLVEMENT_LABELS[involvement] ?? affair.involvement;
  }
  return AFFAIR_STATUS_LABELS[affair.status as AffairStatus] ?? affair.status;
}

/**
 * Same two badges as `PoliticianCard`: definitive convictions only, so a search result never
 * says more than the profile it links to (presumption of innocence).
 */
export function politicianConvictionFlags(p: {
  hasProbityConviction?: boolean;
  hasPoliticalFinancingConviction?: boolean;
}): ConvictionFlag[] {
  const flags: ConvictionFlag[] = [];
  if (p.hasProbityConviction) {
    flags.push({
      label: "Condamnation (probité)",
      title: "Condamnation définitive pour atteinte à la probité",
      tone: "probity",
    });
  }
  if (p.hasPoliticalFinancingConviction) {
    flags.push({
      label: "Financement politique illégal",
      title: "Condamnation définitive pour financement politique illégal",
      tone: "financing",
    });
  }
  return flags;
}

const FLAG_CLASSES: Record<ConvictionFlag["tone"], string> = {
  probity: "text-destructive/80 border-destructive/40 bg-destructive/5",
  financing:
    "text-orange-700 border-orange-300 bg-orange-50 dark:text-orange-400 dark:border-orange-800 dark:bg-orange-950/30",
};

export function ConvictionFlagBadge({ flag }: { flag: ConvictionFlag }) {
  return (
    <span
      title={flag.title}
      className={`mr-1 mt-1 inline-block rounded-full border px-2 py-0.5 text-[11px] font-medium ${FLAG_CLASSES[flag.tone]}`}
    >
      {flag.label}
    </span>
  );
}

/** Section title for people, which says when the names only resemble the query. */
export function politicianSectionLabel(
  base: string,
  match: "exact" | "approximate" | undefined
): string {
  if (match === "approximate") return `${base} (orthographe proche)`;
  return base;
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Lower case, accents and punctuation folded, so "Saint-Étienne" and "saint etienne" compare equal. */
function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const POSTAL_CODE = /^\d{5}$/;

/**
 * Whether the query reads as a place rather than a person, which puts Territoires first.
 *
 * A postal code, or the exact name of a commune or department returned, is a place. A prefix of a
 * commune name is one too, unless a returned person's name also contains the query: "Paris" is a
 * commune, "Bayrou" is a person, and "Saint-Ex" with no person behind it is a commune being typed.
 */
export function isTerritoireQuery(query: string, data: GlobalSearchResponse): boolean {
  const q = fold(query);
  if (!q) return false;
  if (POSTAL_CODE.test(query.trim())) return true;

  const placeNames = [
    ...data.communes.map((c) => fold(c.name)),
    ...(data.departements ?? []).map((d) => fold(d.name)),
  ];
  if (placeNames.some((name) => name === q)) return true;

  const personMatches = data.politicians.some((p) => fold(p.fullName).includes(q));
  return !personMatches && placeNames.some((name) => name.startsWith(q));
}

function moveFirst(categories: SearchResultCategory[], key: string): void {
  const index = categories.findIndex((cat) => cat.key === key);
  if (index > 0) categories.unshift(...categories.splice(index, 1));
}

/** Position of `href` in the flattened list, or -1: keeps a keyboard selection across a re-rank. */
export function indexOfResultHref(categories: SearchResultCategory[], href: string | null): number {
  if (!href) return -1;
  return categories.flatMap((cat) => cat.results).findIndex((r) => r.href === href);
}

/**
 * Les seules personnes de l'index local, mises en forme comme une réponse serveur : la palette
 * les affiche dès la frappe, puis la réponse de /api/search/global les remplace.
 */
export function categorizeLocalPoliticians(
  politicians: GlobalSearchResponse["politicians"],
  query: string
): SearchResultCategory[] {
  return categorizeResults(
    {
      politicians,
      parties: [],
      affairs: [],
      scrutins: [],
      factchecks: [],
      dossiers: [],
      communes: [],
    },
    query
  );
}

export function categorizeResults(data: GlobalSearchResponse, query = ""): SearchResultCategory[] {
  const categories: SearchResultCategory[] = [
    {
      key: "politicians",
      label: politicianSectionLabel("Politiques", data.politicianMatch),
      results: data.politicians.map((p) => ({
        href: `/politiques/${p.slug}`,
        primary: p.fullName,
        secondary: p.mandate
          ? (MANDATE_TYPE_LABELS[p.mandate as keyof typeof MANDATE_TYPE_LABELS] ?? p.mandate)
          : undefined,
        badge: p.party ?? undefined,
        badgeColor: p.partyColor ?? undefined,
        avatarUrl: p.photoUrl,
        flags: politicianConvictionFlags(p),
      })),
    },
    {
      key: "scrutins",
      label: "Votes",
      results: data.scrutins.map((s) => ({
        href: `/parlement/votes/${s.slug ?? s.id}`,
        primary: s.title,
        secondary: [
          CHAMBER_LABELS[s.chamber as keyof typeof CHAMBER_LABELS] ?? s.chamber,
          formatDate(s.votingDate),
        ].join(" - "),
      })),
    },
    {
      key: "affairs",
      label: "Affaires",
      results: data.affairs.map((a) => ({
        href: `/affaires/${a.slug}`,
        primary: a.title,
        secondary: a.politicianName,
        badge: affairResultBadge(a),
      })),
    },
    {
      key: "parties",
      label: "Partis",
      results: data.parties.map((p) => ({
        href: `/partis/${p.slug}`,
        primary: p.name,
        secondary: `${p.memberCount} membres`,
        badgeColor: p.color ?? undefined,
      })),
    },
    {
      key: "dossiers",
      label: "Dossiers",
      results: data.dossiers.map((d) => ({
        href: `/parlement/dossiers/${d.slug}`,
        primary: d.aliasLabel ?? d.shortTitle ?? d.title,
        secondary: d.aliasLabel ? `Dossier associé : ${d.title}` : d.status,
      })),
    },
    {
      key: "factchecks",
      label: "Fact-checks",
      results: data.factchecks.map((f) => ({
        href: `/factchecks/${f.slug}`,
        primary: f.title,
        secondary: f.source,
      })),
    },
    {
      key: "territoires",
      label: "Territoires",
      results: [
        ...(data.departements ?? []).map((d) => ({
          href: territoireDepartementPath(d.slug),
          primary: d.name,
          secondary: `Département (${d.code})`,
        })),
        ...data.communes.map((c) => ({
          href: territoireCommunePath(c.id, c.name),
          primary: c.name,
          secondary: `Commune, ${c.departmentName}`,
        })),
      ],
    },
  ];

  if (isTerritoireQuery(query, data)) {
    moveFirst(categories, "territoires");
  } else if (data.partyQuery) {
    // "rn" or "lfi" also matches names containing those letters: the party is what was meant.
    moveFirst(categories, "parties");
  }

  const shortcuts = data.shortcuts ?? [];
  if (shortcuts.length > 0) {
    categories.unshift({
      key: "shortcuts",
      label: "Raccourcis",
      results: shortcuts.map((s) => ({ href: s.href, primary: s.label })),
    });
  }

  return categories.filter((cat) => cat.results.length > 0);
}
