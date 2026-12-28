import { describe, expect, it } from "vitest";
import { lastRunFromMetadataRows, readLastFailure, runKeyFromScriptPath } from "../run-outcome";

const row = (lastSyncAt: string | null, extra: unknown = null) => ({
  lastSyncAt: lastSyncAt ? new Date(lastSyncAt) : null,
  lastDurationS: 12,
  itemCount: 3,
  extra,
});

describe("runKeyFromScriptPath", () => {
  it("names the marker after the script file, whatever starts it", () => {
    expect(runKeyFromScriptPath("/repo/scripts/sync-photos.ts")).toBe("run:sync-photos");
    expect(runKeyFromScriptPath("scripts/compute-stats.ts")).toBe("run:compute-stats");
  });

  it("writes no marker without a recognisable script", () => {
    expect(runKeyFromScriptPath(undefined)).toBeNull();
    expect(runKeyFromScriptPath("/tmp/Weird Name.ts")).toBeNull();
  });
});

describe("readLastFailure", () => {
  it("ignores malformed extras", () => {
    expect(readLastFailure(null)).toBeNull();
    expect(readLastFailure({ lastFailure: { at: "not a date" } })).toBeNull();
    expect(readLastFailure({ lastFailure: "boom" })).toBeNull();
  });
});

describe("lastRunFromMetadataRows", () => {
  it("returns no run for no rows", () => {
    expect(lastRunFromMetadataRows([]).lastRunAt).toBeNull();
  });

  it("takes the most recent success across the keys of a pipeline", () => {
    const run = lastRunFromMetadataRows([
      row("2026-12-20T10:00:00Z"),
      row("2026-12-28T13:57:00Z"),
      row(null),
    ]);
    expect(run.status).toBe("completed");
    expect(run.lastRunAt?.toISOString()).toBe("2026-12-28T13:57:00.000Z");
  });

  it("reads as failed when the last failure came after the last success", () => {
    const run = lastRunFromMetadataRows([
      row("2026-12-27T10:00:00Z", {
        lastFailure: { at: "2026-12-28T10:00:00Z", error: "fetch failed" },
      }),
    ]);
    expect(run).toMatchObject({ status: "failed", error: "fetch failed" });
  });

  it("forgets a failure once a later run succeeded", () => {
    const run = lastRunFromMetadataRows([
      row("2026-12-28T12:00:00Z", {
        lastFailure: { at: "2026-12-28T10:00:00Z", error: "fetch failed" },
      }),
    ]);
    expect(run.status).toBe("completed");
  });

  it("reports a pipeline that only ever failed", () => {
    const run = lastRunFromMetadataRows([
      row(null, { lastFailure: { at: "2026-12-28T10:00:00Z", error: "" } }),
    ]);
    expect(run).toMatchObject({ status: "failed", error: null });
  });
});
