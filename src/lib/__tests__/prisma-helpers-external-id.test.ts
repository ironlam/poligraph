import { describe, it, expect, vi, beforeEach } from "vitest";

const findUnique = vi.fn();
const upsert = vi.fn().mockResolvedValue({});

vi.mock("../db", () => ({
  db: {
    externalId: {
      findUnique: (...a: unknown[]) => findUnique(...a),
      upsert: (...a: unknown[]) => upsert(...a),
    },
  },
}));

import { upsertPoliticianExternalId } from "../prisma-helpers";
import { DataSource } from "../../generated/prisma";

describe("upsertPoliticianExternalId", () => {
  beforeEach(() => {
    findUnique.mockReset();
    upsert.mockClear();
  });

  it("writes nothing and reports no change when the stored row is identical", async () => {
    findUnique.mockResolvedValue({ politicianId: "p1", url: "https://example.org/a" });
    const changed = await upsertPoliticianExternalId(
      "p1",
      DataSource.HATVP,
      "x1",
      "https://example.org/a"
    );
    expect(changed).toBe(false);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("keeps the stored url when none is given", async () => {
    findUnique.mockResolvedValue({ politicianId: "p1", url: "https://example.org/a" });
    expect(await upsertPoliticianExternalId("p1", DataSource.HATVP, "x1")).toBe(false);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("writes and reports a change for a new row, a new url or a new politician", async () => {
    findUnique.mockResolvedValueOnce(null);
    expect(await upsertPoliticianExternalId("p1", DataSource.HATVP, "x1", "u")).toBe(true);
    findUnique.mockResolvedValueOnce({ politicianId: "p1", url: "old" });
    expect(await upsertPoliticianExternalId("p1", DataSource.HATVP, "x1", "new")).toBe(true);
    findUnique.mockResolvedValueOnce({ politicianId: "p2", url: "u" });
    expect(await upsertPoliticianExternalId("p1", DataSource.HATVP, "x1", "u")).toBe(true);
    expect(upsert).toHaveBeenCalledTimes(3);
  });
});
