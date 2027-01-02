import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import {
  SPEAKING_TIME_PARTY_MIN_SHARE,
  SPEAKING_TIME_PARTY_MONTHS,
  SPEAKING_TIME_PROFILE_MONTHS,
  SPEAKING_TIME_PROFILE_TOP_SERVICES,
} from "@/config/speaking-time";
import { PUBLIC_PARTY_WHERE, PUBLIC_POLITICIAN_WHERE } from "@/lib/api/public-contract";
import { db } from "@/lib/db";
import {
  buildCampaignPhases,
  buildProfileSpeakingTime,
  monthOf,
  pickCampaignReleases,
  type MonthlyRelease,
} from "@/lib/speaking-time/aggregate";
import { buildPartySpeakingTime, lastCalendarMonths } from "@/lib/speaking-time/party-shares";
import type {
  PartySpeakingTime,
  PresidentialSpeakingTime,
  ProfileSpeakingTime,
  SpeakingTimeSource,
} from "@/types/speaking-time";
import { isMissingTableError } from "./commune-population";
import { getPublicPresidentialCandidates } from "./presidential-candidates-public";

/**
 * Readers of the Arcom speaking time. Tagged "speaking-time" (the party view adds "parties" and
 * "politicians"):
 * `sync:temps-parole` purges it after a run that wrote something. All tolerate the tables not
 * being created yet (the code can ship before the migration): they then return null, and the pages
 * show nothing.
 */

const iso = (date: Date) => date.toISOString().slice(0, 10);

function toSource(release: { title: string; url: string; publishedAt: Date }): SpeakingTimeSource {
  return { title: release.title, url: release.url, publishedAt: iso(release.publishedAt) };
}

async function orNull<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (error) {
    if (isMissingTableError(error)) return null;
    throw error;
  }
}

/**
 * One monthly file per month, the most recently published when two datasets cover the same
 * month. Bounded by the publication rhythm: twelve files a year (24 rows on 2027-01-01 at most).
 */
async function loadMonthlyReleases() {
  const releases = await db.speakingTimeRelease.findMany({
    where: { kind: "MONTHLY" },
    orderBy: [{ periodStart: "asc" }, { publishedAt: "asc" }],
    select: {
      id: true,
      title: true,
      url: true,
      publishedAt: true,
      periodStart: true,
      datasetSlug: true,
    },
  });
  const byMonth = new Map<string, (typeof releases)[number]>();
  for (const release of releases) byMonth.set(monthOf(iso(release.periodStart)), release);
  return [...byMonth].map(([month, release]) => ({ month, release }));
}

export async function getPoliticianSpeakingTime(
  politicianId: string
): Promise<ProfileSpeakingTime | null> {
  "use cache";
  cacheLife("synced");

  return orNull(async () => {
    // Almost every profile stops here: one indexed read finds no linked label.
    const persons = await db.speakingTimePerson.findMany({
      where: { politicianId },
      select: { personKey: true, label: true },
      take: 5,
    });
    // Tagged only once a label is linked: an import purges the profiles that show the block, not
    // the whole corpus. A label linked for the first time shows when the `synced` entry expires.
    if (persons.length === 0) return null;
    cacheTag("speaking-time");

    const months = (await loadMonthlyReleases()).slice(-SPEAKING_TIME_PROFILE_MONTHS);
    if (months.length === 0) return null;
    const monthByRelease = new Map(months.map(({ month, release }) => [release.id, month]));
    // At most 72 antenna and programme columns per month and label: under 5,000 rows.
    const rows = await db.speakingTime.findMany({
      where: {
        personKey: { in: persons.map((person) => person.personKey) },
        releaseId: { in: [...monthByRelease.keys()] },
      },
      select: { releaseId: true, service: true, programType: true, seconds: true },
    });
    const releases: MonthlyRelease[] = months.map(({ month, release }) => ({
      month,
      source: toSource(release),
    }));
    return buildProfileSpeakingTime({
      label: persons[0]!.label,
      releases,
      figures: rows.map((row) => ({
        month: monthByRelease.get(row.releaseId)!,
        service: row.service,
        programType: row.programType,
        seconds: row.seconds,
      })),
      monthsShown: SPEAKING_TIME_PROFILE_MONTHS,
      topServices: SPEAKING_TIME_PROFILE_TOP_SERVICES,
    });
  });
}

export async function getPresidentialSpeakingTime(
  electionSlug: string
): Promise<PresidentialSpeakingTime | null> {
  "use cache";
  // "politicians": the links depend on which profiles are published.
  cacheTag("speaking-time", "elections", "politicians");
  cacheLife("synced");

  return orNull(async () => {
    // A campaign publishes about fifteen cumulative files: bounded by the calendar.
    const campaign = await db.speakingTimeRelease.findMany({
      where: { kind: "CAMPAIGN", electionSlug },
      select: {
        id: true,
        title: true,
        url: true,
        publishedAt: true,
        periodStart: true,
        periodEnd: true,
      },
    });
    const shown = pickCampaignReleases(
      campaign.map((release) => ({
        id: release.id,
        periodStart: iso(release.periodStart),
        periodEnd: iso(release.periodEnd),
        source: toSource(release),
      }))
    );
    if (shown.length > 0) {
      // About 30 antennas, 15 candidates and 3 kinds of time per file, four periods at most.
      const rows = await db.speakingTime.findMany({
        where: { releaseId: { in: shown.map((release) => release.id) } },
        select: {
          releaseId: true,
          category: true,
          seconds: true,
          person: {
            select: {
              label: true,
              politician: { where: PUBLIC_POLITICIAN_WHERE, select: { slug: true } },
            },
          },
        },
      });
      return {
        phases: buildCampaignPhases(
          shown,
          rows.map((row) => ({
            releaseId: row.releaseId,
            label: row.person.label,
            politicianSlug: row.person.politician?.slug ?? null,
            category: row.category,
            seconds: row.seconds,
          }))
        ),
        monthly: null,
      };
    }

    // No campaign file yet: the latest monthly file, for the running candidates only.
    const latest = (await loadMonthlyReleases()).at(-1);
    if (!latest) return { phases: [], monthly: null };
    const candidates = await getPublicPresidentialCandidates(electionSlug);
    const officialListPublished = candidates.some((candidate) => candidate.status === "OFFICIAL");
    const listed = candidates.filter(
      (candidate) =>
        candidate.politicianSlug !== null &&
        (officialListPublished ? candidate.status === "OFFICIAL" : candidate.status !== "RETIRE")
    );
    // The candidacy is public, but its profile must be too: a withdrawn profile gets no line.
    const publicSlugs = new Set(
      (
        await db.politician.findMany({
          where: {
            ...PUBLIC_POLITICIAN_WHERE,
            slug: { in: listed.map((candidate) => candidate.politicianSlug!) },
          },
          select: { slug: true },
        })
      ).map((politician) => politician.slug)
    );
    const running = listed.filter((candidate) => publicSlugs.has(candidate.politicianSlug!));
    const persons = await db.speakingTimePerson.findMany({
      where: {
        politician: { slug: { in: running.map((candidate) => candidate.politicianSlug!) } },
      },
      select: { personKey: true, politician: { select: { slug: true } } },
    });
    const totals = await db.speakingTime.groupBy({
      by: ["personKey"],
      where: {
        releaseId: latest.release.id,
        personKey: { in: persons.map((person) => person.personKey) },
      },
      _sum: { seconds: true },
    });
    const secondsBySlug = new Map<string, number>();
    const slugByKey = new Map(persons.map((person) => [person.personKey, person.politician?.slug]));
    for (const total of totals) {
      const slug = slugByKey.get(total.personKey);
      if (slug) secondsBySlug.set(slug, (secondsBySlug.get(slug) ?? 0) + (total._sum.seconds ?? 0));
    }
    return {
      phases: [],
      monthly: {
        month: latest.month,
        source: toSource(latest.release),
        candidates: running.map((candidate) => ({
          label: candidate.candidateName,
          politicianSlug: candidate.politicianSlug!,
          seconds: secondsBySlug.get(candidate.politicianSlug!) ?? 0,
        })),
      },
    };
  });
}

const DATA_GOUV_DATASET_URL = "https://www.data.gouv.fr/datasets/";

/**
 * Party view: the latest monthly files added up by affiliation. Campaign files are left out (they
 * count candidates and supporters, not affiliations).
 */
export async function getPartySpeakingTime(): Promise<PartySpeakingTime | null> {
  "use cache";
  // "politicians" too: a party is public through its public members (PUBLIC_PARTY_WHERE), and
  // a publication or a change of party purges that tag, not "parties".
  cacheTag("speaking-time", "parties", "politicians");
  cacheLife("synced");

  return orNull(async () => {
    const all = await loadMonthlyReleases();
    const window = new Set(
      lastCalendarMonths(
        all.map(({ month }) => month),
        SPEAKING_TIME_PARTY_MONTHS
      )
    );
    const months = all.filter(({ month }) => window.has(month));
    if (months.length === 0) return null;
    // One group per affiliation: 85 over the twelve 2025 files.
    const groups = await db.speakingTime.groupBy({
      by: ["affiliation"],
      where: { releaseId: { in: months.map(({ release }) => release.id) } },
      _sum: { seconds: true },
    });
    // Public parties only, so no link points to a page that does not exist: 52 on 2027-01-02.
    const parties = await db.party.findMany({
      where: PUBLIC_PARTY_WHERE,
      select: { slug: true, name: true },
    });
    const sources = new Map<string, PartySpeakingTime["sources"][number]>();
    for (const { release } of months) {
      const publishedAt = iso(release.publishedAt);
      const known = sources.get(release.datasetSlug);
      if (known && known.publishedAt >= publishedAt) continue;
      sources.set(release.datasetSlug, {
        title: release.title,
        url: `${DATA_GOUV_DATASET_URL}${release.datasetSlug}/`,
        publishedAt,
      });
    }
    return buildPartySpeakingTime({
      totals: groups.map((group) => ({
        affiliation: group.affiliation,
        seconds: group._sum.seconds ?? 0,
      })),
      parties: parties.flatMap((party) =>
        party.slug ? [{ slug: party.slug, name: party.name }] : []
      ),
      months: months.map(({ month }) => month),
      sources: [...sources.values()],
      minShare: SPEAKING_TIME_PARTY_MIN_SHARE,
    });
  });
}

/**
 * The party page line: every affiliation of the party view that links to this party, added up
 * (two labels can lead to one party, after a rename within the window), with their labels.
 */
export async function getPartySpeakingShare(slug: string) {
  const view = await getPartySpeakingTime();
  if (!view) return null;
  const rows = [...view.listed, ...view.others].filter((row) => row.partySlug === slug);
  if (rows.length === 0) return null;
  const seconds = rows.reduce((sum, row) => sum + row.seconds, 0);
  return {
    share: seconds / view.countedSeconds,
    labels: rows.flatMap((row) => (row.label === null ? [] : [row.label])),
    firstMonth: view.firstMonth,
    lastMonth: view.lastMonth,
  };
}
