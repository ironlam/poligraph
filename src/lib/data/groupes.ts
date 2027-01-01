import { cacheTag, cacheLife } from "next/cache";
import { db } from "@/lib/db";
import { PUBLIC_POLITICIAN_WHERE } from "@/lib/api/public-contract";
import {
  filterReliableGroupPositions,
  isAnalysisPublishable,
  isGroupStatsPublishable,
} from "@/lib/votes/group-attribution";
import { CURRENT_LEGISLATURE } from "@/config/scrutin-importance";
import {
  parseReasons,
  type Reason,
  type ReasonQuote,
  type ReasonsPayload,
} from "@/services/scrutin-substance/reasons";
import type { GroupPosition, Chamber, PoliticalPosition } from "@/generated/prisma";
import { POLITICAL_POSITION_ORDER } from "@/config/labels";
import type { HemicyclePlacement } from "@/lib/share-card";
import { currentPresidencies } from "@/lib/parlement/group-presidencies";
import { getParliamentaryGroupConfig } from "@/config/parliamentaryGroups";
import { SCRUTIN_PAGE_DATA_TAG, scrutinAnalysisTag } from "@/lib/cache-tags";
import {
  getGovernmentProjectPositionDataset,
  type GovernmentProjectGroupSummary,
  type GovernmentProjectPositionDataset,
} from "@/lib/data/government-project-positions";

export interface ScrutinGroupPositionData {
  id: string;
  position: GroupPosition;
  forCount: number;
  againstCount: number;
  abstainCount: number;
  cohesionPct: number;
  group: {
    id: string;
    code: string;
    name: string;
    shortName: string | null;
    color: string | null;
    slug: string | null;
  };
}

export async function getScrutinGroupPositions(
  scrutinId: string
): Promise<ScrutinGroupPositionData[]> {
  "use cache";
  cacheTag("votes", SCRUTIN_PAGE_DATA_TAG);
  cacheLife("synced");

  const rows = await db.scrutinGroupPosition.findMany({
    where: { scrutinId },
    include: {
      group: {
        select: {
          id: true,
          code: true,
          name: true,
          shortName: true,
          color: true,
          slug: true,
          chamber: true,
          legislature: true,
        },
      },
      scrutin: { select: { chamber: true, legislature: true } },
    },
    orderBy: [{ position: "asc" }, { forCount: "desc" }],
  });
  return toPublicGroupPositions(rows);
}

/**
 * Écarte les positions dont le groupe n'est pas celui de la législature du scrutin
 * (voir group-attribution.ts) et retire les champs de contrôle du contrat public.
 */
function toPublicGroupPositions<
  T extends ScrutinGroupPositionData & {
    scrutin: { chamber: Chamber; legislature: number };
    group: ScrutinGroupPositionData["group"] & { chamber: Chamber; legislature: number | null };
  },
>(rows: T[]) {
  return filterReliableGroupPositions(rows).map(
    ({ scrutin: _scrutin, group: { chamber: _c, legislature: _l, ...group }, ...rest }) => ({
      ...rest,
      group,
    })
  );
}

export function groupPositionsByScrutinId(
  rows: (ScrutinGroupPositionData & { scrutinId: string })[]
): Map<string, ScrutinGroupPositionData[]> {
  const map = new Map<string, ScrutinGroupPositionData[]>();
  for (const row of rows) {
    const { scrutinId, ...rest } = row;
    const bucket = map.get(scrutinId);
    if (bucket) bucket.push(rest);
    else map.set(scrutinId, [rest]);
  }
  return map;
}

export async function getScrutinGroupPositionsBatch(
  scrutinIds: string[]
): Promise<Map<string, ScrutinGroupPositionData[]>> {
  "use cache";
  cacheTag("votes");
  cacheLife("synced");

  if (scrutinIds.length === 0) return new Map();

  const rows = await db.scrutinGroupPosition.findMany({
    where: { scrutinId: { in: scrutinIds } },
    include: {
      group: {
        select: {
          id: true,
          code: true,
          name: true,
          shortName: true,
          color: true,
          slug: true,
          chamber: true,
          legislature: true,
        },
      },
      scrutin: { select: { chamber: true, legislature: true } },
    },
    orderBy: [{ position: "asc" }, { forCount: "desc" }],
  });
  return groupPositionsByScrutinId(toPublicGroupPositions(rows));
}

export interface ReasonSpeakerView {
  name: string;
  /** Slug of the public politician sheet, when the speaker is matched to one. */
  slug: string | null;
  /** Current parliamentary group (not dated to the vote). Null for ministers. */
  groupCode: string | null;
  groupName: string | null;
  /** Speaking as a member of the Government (the role comes from the transcript). */
  government: boolean;
  role: string | null;
}
export interface ReasonView {
  text: string;
  shared: boolean;
  speakers: ReasonSpeakerView[];
  quotes: ReasonQuote[];
}
export interface ReasonsView {
  for: ReasonView[];
  against: ReasonView[];
}

export interface ScrutinAnalysisData {
  sourceUrl?: string | null;
  commonDiscussion?: boolean;
  argumentsFor: string;
  argumentsAgainst: string;
  sourceType: string;
  modelVersion: string;
  /** Structured reasons, absent on analyses written before they existed. */
  reasons?: ReasonsView | null;
}

const GOVERNMENT_ROLE = /ministre|secr[ée]taire d['’]état|garde des sceaux|premier ministre/i;

/** Find the public politician sheet and current group of each speaker, by the official
 * actor id. A speaker without a public sheet stays listed, without a link. */
async function resolveReasons(payload: ReasonsPayload, votingDate: Date): Promise<ReasonsView> {
  const refs = [...payload.for, ...payload.against].flatMap((r) =>
    r.speakers.flatMap((sp) => (sp.actorRef ? [sp.actorRef] : []))
  );
  const rows = refs.length
    ? await db.externalId.findMany({
        where: {
          source: "ASSEMBLEE_NATIONALE",
          externalId: { in: [...new Set(refs)] },
          politician: PUBLIC_POLITICIAN_WHERE,
        },
        select: {
          externalId: true,
          politician: {
            select: {
              slug: true,
              participation: { select: { groupCode: true, groupName: true } },
              // The transcript rarely states a minister's role: the mandate in force on the
              // day of the vote is the reliable source.
              mandates: {
                where: {
                  type: "MINISTRE",
                  startDate: { lte: votingDate },
                  OR: [{ endDate: null }, { endDate: { gte: votingDate } }],
                },
                select: { title: true },
                take: 1,
              },
            },
          },
        },
      })
    : [];
  const byRef = new Map(rows.flatMap((r) => (r.politician ? [[r.externalId, r.politician]] : [])));
  const view = (r: Reason): ReasonView => ({
    text: r.text,
    shared: r.shared,
    quotes: r.quotes,
    speakers: r.speakers.map((sp) => {
      const pol = sp.actorRef ? byRef.get(sp.actorRef) : undefined;
      const ministry = pol?.mandates?.[0]?.title ?? null;
      const government = (!!sp.role && GOVERNMENT_ROLE.test(sp.role)) || ministry !== null;
      return {
        name: sp.name,
        slug: pol?.slug ?? null,
        groupCode: government ? null : (pol?.participation?.groupCode ?? null),
        groupName: government ? null : (pol?.participation?.groupName ?? null),
        government,
        role: sp.role ?? ministry,
      };
    }),
  });
  return { for: payload.for.map(view), against: payload.against.map(view) };
}

export async function getScrutinAnalysis(scrutinId: string): Promise<ScrutinAnalysisData | null> {
  "use cache";
  cacheTag("votes", "scrutin-analysis", scrutinAnalysisTag(scrutinId), SCRUTIN_PAGE_DATA_TAG);
  cacheLife("synced");

  const row = await db.scrutinAnalysis.findUnique({
    where: { scrutinId },
    select: {
      argumentsFor: true,
      argumentsAgainst: true,
      reasons: true,
      sourceType: true,
      modelVersion: true,
      sourceUrl: true,
      commonDiscussion: true,
      scrutin: { select: { chamber: true, legislature: true, votingDate: true } },
    },
  });
  if (!row) return null;

  // Une analyse peut citer des groupes : on ne la publie pas pour une législature dont les
  // groupes ne sont pas attestés (group-attribution.ts).
  const { scrutin, reasons: storedReasons, ...analysis } = row;
  if (scrutin.chamber === "AN" && !analysis.sourceUrl) return null;
  if (!isAnalysisPublishable(scrutin, CURRENT_LEGISLATURE)) return null;
  const parsed = parseReasons(storedReasons);
  return {
    ...analysis,
    reasons: parsed ? await resolveReasons(parsed, scrutin.votingDate) : null,
  };
}

export interface GroupListingItem {
  id: string;
  code: string;
  name: string;
  shortName: string | null;
  color: string | null;
  slug: string | null;
  chamber: Chamber;
  politicalPosition: string | null;
  seatCount: number;
  stats: {
    cohesionPct: number;
    governmentAlignmentPct: number;
    finalVoteAlignmentPct: number;
    averageParticipationPct: number | null;
  } | null;
  governmentProjectPositions: GovernmentProjectGroupSummary | null;
}

export async function getGroupesListing(
  options: {
    chamber?: Chamber;
    legislature?: number;
    includeGovernmentProjectPositions?: boolean;
  } = {}
): Promise<GroupListingItem[]> {
  "use cache";
  cacheTag("votes", "groupes");
  cacheLife("synced");

  const { chamber, legislature = 17, includeGovernmentProjectPositions = false } = options;

  const governmentProjectsPromise: Promise<GovernmentProjectPositionDataset> =
    !includeGovernmentProjectPositions || chamber === "SENAT"
      ? Promise.resolve({ legislature, groups: {} })
      : getGovernmentProjectPositionDataset(legislature);
  const [groups, governmentProjects] = await Promise.all([
    db.parliamentaryGroup.findMany({
      where: {
        ...(chamber && { chamber }),
        // AN groups have legislature set; Senate groups don't (staggered renewals)
        OR: [{ legislature }, { legislature: null }],
      },
      include: {
        stats: {
          take: 1,
          orderBy: { computedAt: "desc" },
        },
        _count: {
          select: {
            mandates: {
              where: {
                mandate: { isCurrent: true },
              },
            },
          },
        },
      },
      orderBy: { code: "asc" },
    }),
    governmentProjectsPromise,
  ]);

  return groups.map((g) => ({
    id: g.id,
    code: g.code,
    name: g.name,
    shortName: g.shortName,
    color: g.color,
    slug: g.slug,
    chamber: g.chamber,
    politicalPosition: g.politicalPosition,
    seatCount: g._count.mandates,
    stats:
      isGroupStatsPublishable(g.chamber) && g.stats[0]
        ? {
            cohesionPct: g.stats[0].cohesionPct,
            governmentAlignmentPct: g.stats[0].governmentAlignmentPct,
            finalVoteAlignmentPct: g.stats[0].finalVoteAlignmentPct,
            averageParticipationPct: null,
          }
        : null,
    governmentProjectPositions:
      g.chamber === "AN"
        ? (governmentProjects.groups[getParliamentaryGroupConfig(g.code, "AN")?.code ?? g.code]
            ?.summary ?? null)
        : null,
  }));
}

/**
 * The group's position on the chamber's key votes (`ScrutinImportance.isKeyVote`), latest first.
 *
 * A key vote is chosen for what it decides, not for how united the group was, so the list shows
 * how the group voted on the texts that matter, agreeing or not. When the chamber has no key vote
 * attested for this group yet, it falls back to the votes where the group was most united.
 * Bounded by `limit`: the list never grows with the chamber's history.
 */
export async function getGroupKeyVotes(groupId: string, limit = 6) {
  "use cache";
  cacheTag("votes", "groupes");
  cacheLife("synced");

  // Un groupe AN n'atteste que les scrutins de sa propre législature (group-attribution.ts).
  const group = await db.parliamentaryGroup.findUnique({
    where: { id: groupId },
    select: { chamber: true, legislature: true },
  });
  if (!group) return [];
  if (group.chamber === "AN" && group.legislature === null) return [];

  const legislatureScope =
    group.chamber === "AN" ? { legislature: group.legislature as number } : {};
  const include = {
    scrutin: {
      select: {
        id: true,
        externalId: true,
        slug: true,
        title: true,
        votingDate: true,
        legislature: true,
        chamber: true,
        votesFor: true,
        votesAgainst: true,
        votesAbstain: true,
        result: true,
        sourceUrl: true,
        theme: true,
        type: true,
        // Plan 6: public policy title (shown only when APPROVED + valid).
        policyTitle: {
          select: {
            status: true,
            policyTitle: true,
            policySubtitle: true,
            officialSourceUrl: true,
            proceduralLabel: true,
          },
        },
      },
    },
  } as const;

  const keyVotes = await db.scrutinGroupPosition.findMany({
    where: {
      groupId,
      scrutin: { ...legislatureScope, importance: { isKeyVote: true } },
    },
    orderBy: { scrutin: { votingDate: "desc" } },
    take: limit,
    include,
  });
  if (keyVotes.length > 0) return keyVotes;

  return db.scrutinGroupPosition.findMany({
    where: { groupId, scrutin: legislatureScope },
    orderBy: { cohesionPct: "desc" },
    take: limit,
    include,
  });
}

/**
 * Where a group sits among the groups of its chamber, for the hemicycle of its share card.
 *
 * Benches are ordered by declared political position, the same order as the hemicycle of the
 * statistics page, with the code as a tie-break so two renders agree. A group without a declared
 * position (the non-inscrits, for one) has no place to be drawn at: null, rather than a seat
 * invented at one end, which would read as a political label. Seats are counted like
 * `getGroupeDetail` counts them, so the card and the page give the same number.
 */
export async function getGroupHemicyclePlacement(
  groupId: string,
  chamber: Chamber
): Promise<HemicyclePlacement | null> {
  "use cache";
  cacheTag("votes", "groupes");
  cacheLife("synced");

  const sitting = { mandate: { isCurrent: true, politician: PUBLIC_POLITICIAN_WHERE } };
  const groups = await db.parliamentaryGroup.findMany({
    where: { chamber, mandates: { some: sitting } },
    select: {
      id: true,
      code: true,
      politicalPosition: true,
      _count: { select: { mandates: { where: sitting } } },
    },
  });

  const self = groups.find((group) => group.id === groupId);
  if (!self || self.politicalPosition === null || self._count.mandates === 0) return null;

  const rank = (position: PoliticalPosition | null) =>
    position === null
      ? POLITICAL_POSITION_ORDER.length
      : POLITICAL_POSITION_ORDER.indexOf(position);
  const ordered = [...groups].sort(
    (a, b) =>
      rank(a.politicalPosition) - rank(b.politicalPosition) || a.code.localeCompare(b.code, "fr")
  );
  const index = ordered.findIndex((group) => group.id === groupId);
  const count = (list: typeof ordered) =>
    list.reduce((sum, group) => sum + group._count.mandates, 0);

  return {
    before: count(ordered.slice(0, index)),
    seats: self._count.mandates,
    total: count(ordered),
  };
}

export interface GroupPresident {
  politician: {
    slug: string;
    firstName: string;
    lastName: string;
    fullName: string;
    civility: string | null;
    photoUrl: string | null;
    blobPhotoUrl: string | null;
  };
  /** Start of the uninterrupted presidency, see `currentPresidencies`. */
  since: Date;
  /** The official file the period was read from. */
  sourceUrl: string;
}

/**
 * Who presides a group today. Empty when the chamber publishes no sitting president for it (the
 * non-inscrits have none) or when the person has no public profile: the page and the card then
 * show nothing rather than a name without a source.
 */
export async function getGroupPresidents(groupId: string): Promise<GroupPresident[]> {
  "use cache";
  cacheTag("votes", "groupes");
  cacheLife("synced");

  const periods = await db.parliamentaryGroupPresidency.findMany({
    where: { parliamentaryGroupId: groupId, politician: PUBLIC_POLITICIAN_WHERE },
    select: {
      politicianId: true,
      startDate: true,
      endDate: true,
      sourceUrl: true,
      politician: {
        select: {
          slug: true,
          firstName: true,
          lastName: true,
          fullName: true,
          civility: true,
          photoUrl: true,
          blobPhotoUrl: true,
        },
      },
    },
  });

  return currentPresidencies(periods, new Date()).map(({ period, since }) => ({
    politician: period.politician,
    since,
    sourceUrl: period.sourceUrl,
  }));
}

export async function getGroupeDetail(slug: string) {
  "use cache";
  cacheTag("votes", "groupes");
  cacheLife("synced");

  const group = await db.parliamentaryGroup.findUnique({
    where: { slug },
    include: {
      stats: { take: 1, orderBy: { computedAt: "desc" } },
      mandates: {
        where: { mandate: { isCurrent: true, politician: PUBLIC_POLITICIAN_WHERE } },
        include: {
          mandate: {
            include: {
              politician: {
                select: {
                  id: true,
                  slug: true,
                  firstName: true,
                  lastName: true,
                  fullName: true,
                  photoUrl: true,
                  blobPhotoUrl: true,
                  currentParty: { select: { shortName: true } },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!group) return null;

  return {
    ...group,
    stats: isGroupStatsPublishable(group.chamber)
      ? group.stats.map((stats) => ({ ...stats, averageParticipationPct: null }))
      : [],
    seatCount: group.mandates.length,
    members: group.mandates.map((m) => m.mandate.politician),
  };
}
