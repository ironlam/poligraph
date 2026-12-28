import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  executeRaw: vi.fn(async () => 1),
}));

vi.mock("@/lib/db", () => ({
  db: { $queryRaw: h.queryRaw, $executeRaw: h.executeRaw },
}));

import { withRunLease } from "../run-lease";

/** The holder passed to the acquiring INSERT, i.e. the third interpolated value. */
function holderOf(call: unknown[]): string {
  return call[3] as string;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("withRunLease", () => {
  it("runs the job and frees the lease when it holds it", async () => {
    h.queryRaw.mockImplementation(async (...args: unknown[]) => [{ cursor: holderOf(args) }]);
    const job = vi.fn(async () => "done");

    await expect(withRunLease("sync-photos", job)).resolves.toBe("done");

    expect(job).toHaveBeenCalledOnce();
    const release = h.executeRaw.mock.calls.at(-1)! as unknown[];
    expect((release[0] as string[]).join("?")).toContain('"lastSyncAt" = NULL');
    expect(release).toContain("lease:sync-photos");
  });

  it("does not run the job while another run holds the lease", async () => {
    h.queryRaw.mockResolvedValue([]);
    const job = vi.fn(async () => "done");

    await expect(withRunLease("sync-photos", job)).resolves.toBeNull();

    expect(job).not.toHaveBeenCalled();
    expect(h.executeRaw).not.toHaveBeenCalled();
  });

  it("frees the lease when the job throws", async () => {
    h.queryRaw.mockImplementation(async (...args: unknown[]) => [{ cursor: holderOf(args) }]);

    await expect(
      withRunLease("sync-photos", async () => {
        throw new Error("boom");
      })
    ).rejects.toThrow("boom");

    expect(h.executeRaw).toHaveBeenCalledOnce();
  });
});
