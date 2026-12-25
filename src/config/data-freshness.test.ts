import { describe, expect, it } from "vitest";
import {
  FRESHNESS_DATASETS,
  buildDatasetFreshness,
  computeFreshnessStatus,
  latestSyncFor,
  toCalendarDay,
  toParisDay,
  type FreshnessDatasetConfig,
} from "./data-freshness";

const NOW = new Date("2026-12-25T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000);

const votes = FRESHNESS_DATASETS.find((d) => d.id === "votes") as FreshnessDatasetConfig;
const affaires = FRESHNESS_DATASETS.find((d) => d.id === "affaires") as FreshnessDatasetConfig;

describe("latestSyncFor", () => {
  const rows = [
    { sourceKey: "votes-an-zip:17", lastSyncAt: new Date("2026-12-20T10:00:00Z") },
    { sourceKey: "votes-an-zip:17:recent", lastSyncAt: new Date("2026-12-25T11:57:00Z") },
    { sourceKey: "votes-senat:2026", lastSyncAt: new Date("2026-12-17T19:00:00Z") },
    { sourceKey: "official-groups-an-zip:17", lastSyncAt: new Date("2026-12-25T11:58:00Z") },
    { sourceKey: "votes-senat:2027", lastSyncAt: null },
  ];

  it("keeps the most recent pass among the keys of the dataset", () => {
    expect(latestSyncFor(votes.syncKeyPrefixes, rows)?.toISOString()).toBe(
      "2026-12-25T11:57:00.000Z"
    );
  });

  it("ignores keys of other pipelines and passes never completed", () => {
    expect(latestSyncFor(["votes-senat:"], rows)?.toISOString()).toBe("2026-12-17T19:00:00.000Z");
    expect(latestSyncFor([], rows)).toBeNull();
  });
});

describe("computeFreshnessStatus", () => {
  it("is on schedule within the delay and late past it", () => {
    expect(computeFreshnessStatus(votes, hoursAgo(10), NOW)).toBe("on_schedule");
    expect(computeFreshnessStatus(votes, hoursAgo(73), NOW)).toBe("late");
  });

  it("is late when a tracked dataset has no pass at all", () => {
    expect(computeFreshnessStatus(votes, null, NOW)).toBe("late");
  });

  it("is not tracked when the dataset has no recorded pass by design", () => {
    expect(computeFreshnessStatus(affaires, hoursAgo(1), NOW)).toBe("not_tracked");
  });
});

describe("day formatting", () => {
  it("reads an instant as a Paris day", () => {
    expect(toParisDay(new Date("2026-12-24T23:30:00Z"))).toBe("2026-12-25");
    expect(toParisDay(new Date("2026-07-14T21:59:00Z"))).toBe("2026-07-14");
  });

  it("keeps a calendar date stored at midnight UTC on its day", () => {
    expect(toCalendarDay(new Date("2026-12-18T00:00:00Z"))).toBe("2026-12-18");
  });
});

describe("buildDatasetFreshness", () => {
  it("serves modification dates as days, never as instants", () => {
    const out = buildDatasetFreshness(
      affaires,
      {
        lastSuccessfulSync: null,
        lastContentChange: new Date("2026-12-21T07:21:22.814Z"),
        latestItemDate: null,
      },
      NOW
    );
    expect(out.lastContentChange).toBe("2026-12-21");
    expect(out.status).toBe("not_tracked");
    expect(out.lastSuccessfulSync).toBeNull();
  });

  it("never reports a pass for an untracked dataset, even if a key matched", () => {
    const out = buildDatasetFreshness(
      affaires,
      { lastSuccessfulSync: hoursAgo(1), lastContentChange: null, latestItemDate: null },
      NOW
    );
    expect(out.lastSuccessfulSync).toBeNull();
  });

  it("carries the pass, the change day and the latest item day for votes", () => {
    const out = buildDatasetFreshness(
      votes,
      {
        lastSuccessfulSync: hoursAgo(2),
        lastContentChange: new Date("2026-12-19T05:00:37Z"),
        latestItemDate: new Date("2026-12-18T00:00:00Z"),
      },
      NOW
    );
    expect(out).toMatchObject({
      id: "votes",
      status: "on_schedule",
      lastSuccessfulSync: "2026-12-25T10:00:00.000Z",
      lastContentChange: "2026-12-19",
      latestItemDate: "2026-12-18",
    });
  });
});

describe("FRESHNESS_DATASETS", () => {
  it("pairs a delay with every tracked dataset, and none with the others", () => {
    for (const dataset of FRESHNESS_DATASETS) {
      expect(dataset.syncKeyPrefixes.length > 0).toBe(dataset.lateAfterHours !== null);
    }
  });
});
