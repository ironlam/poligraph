import type { JurisdictionOrder } from "@/generated/prisma";
import {
  Prisma,
  type AffairCategory,
  type AffairStatus,
  type Involvement,
  type MandateType,
} from "@/generated/prisma";
import {
  AFFAIR_CATEGORY_LABELS,
  getAffairStatusDescription,
  getAffairStatusLabel,
  AFFAIR_STATUS_NEEDS_PRESUMPTION,
  FACTCHECK_ALLOWED_SOURCES,
  INVOLVEMENT_LABELS,
  JURISDICTION_ORDER_LABELS,
} from "@/config/labels";
import {
  CERTAINTY_LABELS,
  getAttributedCertaintyLevel,
  getAttributedAffairStatus,
} from "@/config/certainty";
import { isCountedInAdverseAggregates } from "@/lib/affairs/public-filters";
import { getJudicialMaturity, MATURITY_LABELS } from "@/config/judicial-maturity";

/**
 * Canonical public boundary shared by API consumers (including MCP clients).
 * Public routes must never widen these predicates based on user input.
 */
export const PUBLIC_POLITICIAN_PUBLICATION_STATUS = "PUBLISHED" as const;

export const PUBLIC_POLITICIAN_WHERE = {
  publicationStatus: PUBLIC_POLITICIAN_PUBLICATION_STATUS,
} satisfies Prisma.PoliticianWhereInput;

/**
 * A party is public when a public politician is attached to it, or when a publicly tracked
 * presidential candidacy names it. The second branch exists because the presidential hub already
 * names these parties: a movement founded for a run has no elected member yet, and its page
 * must not 404 while the hub links a candidate to it.
 *
 * The candidacy branch repeats PUBLIC_TRACKED_PRESIDENTIAL_CANDIDACY_WHERE instead of importing
 * it (that module imports this one); a test asserts the two stay equal.
 *
 * Shape matters: callers spread this object next to their own `OR` and `AND` keys, so an
 * `OR` here would be silently overwritten and the gate dropped. Hence the De Morgan form
 * under `NOT`, a key no caller uses.
 */
export const PUBLIC_PARTY_TRACKED_CANDIDACY_WHERE = {
  status: { not: null },
  sourceUrl: { not: null },
  sourceLabel: { not: null },
  politicianId: { not: null },
  politician: { is: PUBLIC_POLITICIAN_WHERE },
} satisfies Prisma.CandidacyWhereInput;

export const PUBLIC_PARTY_WHERE = {
  NOT: {
    politicians: { none: PUBLIC_POLITICIAN_WHERE },
    candidacies: { none: PUBLIC_PARTY_TRACKED_CANDIDACY_WHERE },
  },
} satisfies Prisma.PartyWhereInput;

export function getPublicPartySqlWhere(): Prisma.Sql {
  return Prisma.sql`(
    EXISTS (
      SELECT 1
      FROM "Politician" public_party_member
      WHERE public_party_member."currentPartyId" = p."id"
        AND public_party_member."publicationStatus" = ${PUBLIC_POLITICIAN_PUBLICATION_STATUS}
    )
    OR EXISTS (
      SELECT 1
      FROM "Candidacy" public_party_candidacy
      JOIN "Politician" public_party_candidate
        ON public_party_candidate."id" = public_party_candidacy."politicianId"
      WHERE public_party_candidacy."partyId" = p."id"
        AND public_party_candidacy."status" IS NOT NULL
        AND public_party_candidacy."sourceUrl" IS NOT NULL
        AND public_party_candidacy."sourceLabel" IS NOT NULL
        AND public_party_candidate."publicationStatus" = ${PUBLIC_POLITICIAN_PUBLICATION_STATUS}
    )
  )`;
}

export const PUBLIC_FACTCHECK_PUBLICATION_STATUS = "PUBLISHED" as const;
export const PUBLIC_FACTCHECK_SOURCES = FACTCHECK_ALLOWED_SOURCES;

export function isAllowedFactCheckSource(source: string): boolean {
  return (PUBLIC_FACTCHECK_SOURCES as readonly string[]).includes(source);
}

/**
 * Public fact-check predicate for Prisma queries. When a source is supplied it
 * is combined with, never substituted for, the publication + allow-list gate.
 */
export function getPublicFactCheckWhere(source?: string): Prisma.FactCheckWhereInput {
  const base: Prisma.FactCheckWhereInput = {
    publicationStatus: PUBLIC_FACTCHECK_PUBLICATION_STATUS,
    source: { in: [...PUBLIC_FACTCHECK_SOURCES] },
  };

  return source ? { AND: [base, { source }] } : base;
}

/**
 * SQL equivalent of getPublicFactCheckWhere() for raw queries. Only the two
 * fixed aliases used by public statistics/search are accepted, so no caller can
 * interpolate an arbitrary SQL identifier.
 */
export function getPublicFactCheckSqlWhere(alias: "fc" | "fc2" = "fc"): Prisma.Sql {
  if (alias === "fc2") {
    return Prisma.sql`fc2."publicationStatus" = ${PUBLIC_FACTCHECK_PUBLICATION_STATUS}
      AND fc2.source IN (${Prisma.join(PUBLIC_FACTCHECK_SOURCES)})`;
  }

  return Prisma.sql`fc."publicationStatus" = ${PUBLIC_FACTCHECK_PUBLICATION_STATUS}
    AND fc.source IN (${Prisma.join(PUBLIC_FACTCHECK_SOURCES)})`;
}

/**
 * Editorial semantics for an affair as consumed outside the web UI.
 * The status still describes the affair, but `statusAppliesToPolitician`
 * prevents a consumer from attributing it to a victim/plaintiff/mention.
 */
export function getPublicAffairSemantics(affair: {
  status: AffairStatus;
  category: AffairCategory;
  involvement: Involvement;
  /**
   * Obligatoire : sans lui, un consommateur reçoit « condamnation définitive »
   * sans savoir si elle vient d'un tribunal correctionnel ou de la chambre du
   * contentieux de la Cour des comptes, alors que nos propres compteurs les
   * distinguent. L'optionnel aurait laissé les appelants l'oublier en silence.
   */
  jurisdictionOrder: JurisdictionOrder;
}) {
  const personalStatus = getAttributedAffairStatus(affair);
  const statusAppliesToPolitician = personalStatus !== null;
  const certaintyLevel = getAttributedCertaintyLevel(affair);
  const judicialMaturity = getJudicialMaturity(affair.status);

  return {
    involvementLabel: INVOLVEMENT_LABELS[affair.involvement],
    statusLabel: getAffairStatusLabel(affair.status, affair.jurisdictionOrder),
    statusDescription: getAffairStatusDescription(affair.status, affair.jurisdictionOrder),
    categoryLabel: AFFAIR_CATEGORY_LABELS[affair.category],
    statusAppliesToPolitician,
    // Champs explicites pour les audits et réutilisateurs : null ne signifie pas relaxe.
    procedureStatus: affair.status,
    personalStatus,
    personalStatusLabel: statusAppliesToPolitician
      ? getAffairStatusLabel(affair.status, affair.jurisdictionOrder)
      : null,
    needsPresumption: statusAppliesToPolitician && AFFAIR_STATUS_NEEDS_PRESUMPTION[affair.status],
    certaintyLevel,
    certaintyLabel: certaintyLevel ? CERTAINTY_LABELS[certaintyLevel] : null,
    judicialMaturity,
    judicialMaturityLabel: MATURITY_LABELS[judicialMaturity],
    jurisdictionOrder: affair.jurisdictionOrder,
    jurisdictionOrderLabel: JURISDICTION_ORDER_LABELS[affair.jurisdictionOrder],
    // Dit explicitement ce que nos compteurs font de l'affaire, pour qu'un
    // réutilisateur puisse reproduire l'agrégat sans deviner la règle.
    countedInAdverseAggregates: isCountedInAdverseAggregates(affair),
  };
}

export type PublicFieldPublicationStatus = "AVAILABLE" | "UNVERIFIED";

/**
 * Temporary publication guard for #698. Senator start dates currently lack
 * individual provenance, so consumers may keep the raw field for compatibility
 * but must not present it as verified tenure until the source invariant is fixed.
 */
export function getMandateStartDatePublicationStatus(
  type: MandateType
): PublicFieldPublicationStatus {
  return type === "SENATEUR" ? "UNVERIFIED" : "AVAILABLE";
}
