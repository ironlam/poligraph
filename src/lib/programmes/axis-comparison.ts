import {
  THEMATIC_AXIS_POLE_A,
  THEMATIC_AXIS_POLE_B,
  THEMATIC_AXIS_SCOPE,
  THEMATIC_AXIS_SHORT_LABELS,
  THEMATIC_AXIS_LABELS,
} from "@/config/labels";
import type { ThematicAxis } from "@/generated/prisma";
import { POSITION_MAX } from "./matching";

/** The fewest sourced parties an axis needs before a comparison on it means anything. */
export const MIN_PARTIES_PER_AXIS = 2;

const AXIS_ORDER: ThematicAxis[] = [
  "ECONOMIC_ROLE",
  "SOCIETAL_NORMS",
  "ECOLOGICAL_TRANSITION",
  "SECURITY_LIBERTIES",
  "DEMOCRACY_INSTITUTIONS",
  "EUROPEAN_INTEGRATION",
  "IMMIGRATION",
  "FOREIGN_AFFAIRS",
  "URBAN_PLANNING",
  "PUBLIC_SERVICES",
  "MOBILITY",
];

export type ComparablePlatform = {
  party: {
    slug: string | null;
    name: string;
    shortName: string | null;
    color: string | null;
  } | null;
  election: { title: string };
  proposals: {
    axis: ThematicAxis;
    position: number;
    summary: string;
    sourceUrl: string | null;
    sourceExcerpt: string | null;
  }[];
};

export type AxisComparisonRow = {
  partySlug: string;
  partyName: string;
  label: string;
  color: string | null;
  electionTitle: string;
  /** Null when the programme does not address the axis, or addresses it without a source. */
  position: {
    value: number;
    description: string;
    summary: string;
    sourceUrl: string;
    sourceExcerpt: string | null;
  } | null;
};

export type AxisComparison = {
  axis: ThematicAxis;
  shortLabel: string;
  label: string;
  poleA: string;
  poleB: string;
  rows: AxisComparisonRow[];
};

/**
 * Says where a position sits in words, so the dot on the scale is never the only carrier of the
 * information (screen readers, colour, small screens). Both poles are named the same way.
 */
export function describePosition(value: number, poleA: string, poleB: string): string {
  if (value === 0) return "Position médiane entre les deux pôles";
  let pole = poleB;
  if (value < 0) pole = poleA;
  const strength = Math.abs(value);
  if (strength >= POSITION_MAX) return `Nettement vers « ${pole} »`;
  if (strength === POSITION_MAX - 1) return `Vers « ${pole} »`;
  return `Légèrement vers « ${pole} »`;
}

function toSourcedPosition(
  proposal: ComparablePlatform["proposals"][number] | undefined,
  poleA: string,
  poleB: string
): AxisComparisonRow["position"] {
  const sourceUrl = proposal?.sourceUrl?.trim();
  if (!proposal || !sourceUrl) return null;
  const value = Math.max(-POSITION_MAX, Math.min(POSITION_MAX, proposal.position));
  return {
    value,
    description: describePosition(value, poleA, poleB),
    summary: proposal.summary,
    sourceUrl,
    sourceExcerpt: proposal.sourceExcerpt?.trim() || null,
  };
}

/**
 * One comparison per national axis. A position is only compared when it cites its source: a
 * side-by-side reading of parties is an editorial claim, and an unsourced one cannot be checked
 * by the reader. Axes with fewer than MIN_PARTIES_PER_AXIS sourced parties are left out.
 * Parties are listed alphabetically, never by position, so the order carries no judgement.
 */
export function buildAxisComparisons(platforms: ComparablePlatform[]): AxisComparison[] {
  const parties = platforms
    .flatMap((platform) => {
      const party = platform.party;
      if (party === null || party.slug === null) return [];
      return [{ ...platform, party: { ...party, slug: party.slug } }];
    })
    .sort((a, b) =>
      (a.party.shortName ?? a.party.name).localeCompare(b.party.shortName ?? b.party.name, "fr")
    );

  return AXIS_ORDER.filter((axis) => THEMATIC_AXIS_SCOPE[axis] !== "MUNICIPAL").flatMap((axis) => {
    const poleA = THEMATIC_AXIS_POLE_A[axis];
    const poleB = THEMATIC_AXIS_POLE_B[axis];

    const rows: AxisComparisonRow[] = parties.map((platform) => ({
      partySlug: platform.party.slug,
      partyName: platform.party.name,
      label: platform.party.shortName ?? platform.party.name,
      color: platform.party.color,
      electionTitle: platform.election.title,
      position: toSourcedPosition(
        platform.proposals.find((candidate) => candidate.axis === axis),
        poleA,
        poleB
      ),
    }));

    const sourced = rows.filter((row) => row.position !== null).length;
    if (sourced < MIN_PARTIES_PER_AXIS) return [];

    return [
      {
        axis,
        shortLabel: THEMATIC_AXIS_SHORT_LABELS[axis],
        label: THEMATIC_AXIS_LABELS[axis],
        poleA,
        poleB,
        rows,
      },
    ];
  });
}
