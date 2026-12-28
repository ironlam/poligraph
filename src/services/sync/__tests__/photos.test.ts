import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const h = vi.hoisted(() => ({
  findMany: vi.fn(),
  update: vi.fn(async (_args: { data: Record<string, unknown> }) => ({})),
  getBuffer: vi.fn(),
  get: vi.fn(),
  uploadSourcePhotoCopy: vi.fn(),
  requestProfileRefresh: vi.fn(async () => ({ sent: 1, mode: "targeted" })),
  lockFree: true,
}));

vi.mock("@/lib/db", () => ({
  db: { politician: { findMany: h.findMany, update: h.update } },
}));
vi.mock("@/services/sync/run-lease", () => ({
  withRunLease: vi.fn(async (_job: string, callback: () => unknown) =>
    h.lockFree ? callback() : null
  ),
}));
vi.mock("@/lib/api/http-client", () => ({
  HTTPClient: class {
    getBuffer = h.getBuffer;
    get = h.get;
  },
}));
vi.mock("@/lib/photos/blob", () => ({ uploadSourcePhotoCopy: h.uploadSourcePhotoCopy }));
vi.mock("@/lib/politicians/profile-snapshot/request", () => ({
  requestProfileRefresh: h.requestProfileRefresh,
}));

import { syncPhotos } from "../photos";

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const photo = (size = 5000) => Buffer.concat([Buffer.from(PNG), Buffer.alloc(size - PNG.length)]);
const NOSSENATEURS_PLACEHOLDER = photo(129);

const CURRENT = "https://archive.nossenateurs.fr/senateur/photo/jeanne-martin/120";
const BLOB_URL = "https://abc.public.blob.vercel-storage.com/politicians/pol-1-Xy7";

function politician(overrides: Record<string, unknown> = {}) {
  return {
    id: "pol-1",
    slug: "jeanne-martin",
    firstName: "Jeanne",
    lastName: "Martin",
    fullName: "Jeanne Martin",
    photoUrl: CURRENT,
    photoSource: "nossenateurs",
    blobPhotoUrl: null,
    externalIds: [{ source: "WIKIDATA", externalId: "Q1" }],
    mandates: [],
    ...overrides,
  };
}

/** Wikidata offers one candidate; each URL answers what `responses` says. */
/** What the European Parliament firewall answers a non-browser client. */
const WAF_CHALLENGE = { status: 202, data: Buffer.alloc(0) };

function sources(responses: Record<string, Buffer | Error | typeof WAF_CHALLENGE>) {
  h.get.mockResolvedValue({
    ok: true,
    status: 200,
    data: { claims: { P18: [{ mainsnak: { datavalue: { value: "Jeanne Martin.jpg" } } }] } },
  });
  h.getBuffer.mockImplementation(async (url: string) => {
    const key = Object.keys(responses).find((k) => url.includes(k));
    const answer = key ? responses[key]! : new Error(`404 ${url}`);
    if (answer instanceof Error) throw answer;
    if (!Buffer.isBuffer(answer)) return { ok: true, ...answer };
    return { ok: true, status: 200, data: answer };
  });
}

const lastUpdate = () => h.update.mock.calls.at(-1)![0];

beforeEach(() => {
  vi.clearAllMocks();
  h.lockFree = true;
  h.uploadSourcePhotoCopy.mockResolvedValue(BLOB_URL);
});

describe("syncPhotos --validate", () => {
  it("copies the replacement photo to Blob instead of clearing the copy", async () => {
    h.findMany.mockResolvedValue([politician()]);
    sources({ nossenateurs: NOSSENATEURS_PLACEHOLDER, "Jeanne_Martin.jpg": photo() });

    await syncPhotos({ validateExisting: true });

    expect(lastUpdate().data).toMatchObject({
      photoSource: "wikidata",
      blobPhotoUrl: BLOB_URL,
    });
    expect(lastUpdate().data.photoUrl).toContain("Jeanne_Martin.jpg");
  });

  it("removes a placeholder photo when no other source has a real one", async () => {
    h.findMany.mockResolvedValue([politician()]);
    sources({ nossenateurs: NOSSENATEURS_PLACEHOLDER });

    await syncPhotos({ validateExisting: true });

    expect(lastUpdate().data).toMatchObject({
      photoUrl: null,
      photoSource: null,
      blobPhotoUrl: null,
    });
  });

  it("keeps the photo when its source is only unreachable", async () => {
    h.findMany.mockResolvedValue([politician()]);
    sources({ nossenateurs: new Error("timeout") });

    await syncPhotos({ validateExisting: true });

    expect(lastUpdate().data).not.toHaveProperty("photoUrl");
    expect(lastUpdate().data).toHaveProperty("photoCheckedAt");
  });

  it("creates the missing Blob copy of a valid photo", async () => {
    h.findMany.mockResolvedValue([politician()]);
    sources({ nossenateurs: photo() });

    await syncPhotos({ validateExisting: true });

    expect(h.uploadSourcePhotoCopy).toHaveBeenCalledWith("pol-1", expect.any(Buffer), "image/png");
    expect(lastUpdate().data).toMatchObject({ blobPhotoUrl: BLOB_URL });
    expect(lastUpdate().data).not.toHaveProperty("photoUrl");
  });

  it("still records the new photo when the Blob upload fails", async () => {
    h.findMany.mockResolvedValue([politician()]);
    sources({ nossenateurs: NOSSENATEURS_PLACEHOLDER, "Jeanne_Martin.jpg": photo() });
    h.uploadSourcePhotoCopy.mockRejectedValue(new Error("no token"));

    await syncPhotos({ validateExisting: true });

    expect(lastUpdate().data).toMatchObject({ photoSource: "wikidata", blobPhotoUrl: null });
  });

  it("replaces a placeholder even with a lower-priority source", async () => {
    h.findMany.mockResolvedValue([
      politician({ photoUrl: "https://www.senat.fr/senimg/martin.jpg", photoSource: "senat" }),
    ]);
    sources({ "senat.fr": NOSSENATEURS_PLACEHOLDER, "Jeanne_Martin.jpg": photo() });

    await syncPhotos({ validateExisting: true });

    expect(lastUpdate().data).toMatchObject({ photoSource: "wikidata", blobPhotoUrl: BLOB_URL });
  });

  // Measured on 2026-10-07: every European Parliament photo answered 202 with an
  // empty body, was taken for a placeholder, and 81 official portraits were
  // replaced by a Wikidata photo or removed.
  it("never treats a 202 with an empty body as a placeholder", async () => {
    h.findMany.mockResolvedValue([
      politician({
        photoUrl: "https://www.europarl.europa.eu/mepphoto/1.jpg",
        photoSource: "parlement-europeen",
        blobPhotoUrl: "https://abc.public.blob.vercel-storage.com/politicians/pol-1",
      }),
    ]);
    sources({ europarl: WAF_CHALLENGE, "Jeanne_Martin.jpg": photo() });

    await syncPhotos({ validateExisting: true });

    for (const [args] of h.update.mock.calls) {
      expect(args.data).not.toHaveProperty("photoUrl");
      expect(args.data).not.toHaveProperty("blobPhotoUrl");
    }
  });
});

describe("syncPhotos : sélection", () => {
  const where = () => h.findMany.mock.calls[0]![0].where;

  beforeEach(() => h.findMany.mockResolvedValue([]));

  // A validate run used to walk all 49 667 politicians, 47 600 of them without a
  // photo, and query Wikidata for each: 3 h 24 on 2026-10-07. Finding missing
  // photos is the job of the default mode.
  it("--validate only reads politicians who have a photo", async () => {
    await syncPhotos({ validateExisting: true });

    expect(where()).toEqual({ AND: [{ photoUrl: { not: null } }, { photoUrl: { not: "" } }] });
  });

  it("without --validate, keeps looking for missing photos", async () => {
    await syncPhotos();

    expect(where()).toEqual({ OR: [{ photoUrl: null }, { photoUrl: "" }] });
  });

  it("--slug targets the named politicians, with or without a photo", async () => {
    await syncPhotos({ validateExisting: true, slugs: ["jordan-bardella", "bally-bagayoko"] });

    expect(where()).toEqual({ slug: { in: ["jordan-bardella", "bally-bagayoko"] } });
  });
});

describe("syncPhotos : budget de temps", () => {
  afterEach(() => vi.useRealTimers());

  // The weekly run walks 2 000 politicians inside a 15-minute step. On a slow day the step
  // timeout killed it at 1 800 and marked the whole sync failed (2026-12-20), although every
  // checked politician was already stamped and the next run would have resumed.
  it("stops cleanly once the budget is spent and reports it", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(0);
    h.findMany.mockResolvedValue([
      politician({ id: "pol-1", photoUrl: null }),
      politician({ id: "pol-2", photoUrl: null }),
      politician({ id: "pol-3", photoUrl: null }),
    ]);
    h.get.mockImplementation(async () => {
      vi.setSystemTime(Date.now() + 40_000);
      return { ok: true, status: 200, data: { claims: {} } };
    });

    const result = await syncPhotos({ maxDurationMs: 60_000 });

    expect(result).toMatchObject({ success: true, checked: 2, stoppedOnBudget: true });
    expect(
      h.update.mock.calls.map(([args]) => (args as unknown as { where: { id: string } }).where.id)
    ).toEqual(["pol-1", "pol-2"]);
  });

  it("walks the whole list without a budget", async () => {
    h.findMany.mockResolvedValue([politician({ photoUrl: null }), politician({ photoUrl: null })]);
    h.get.mockResolvedValue({ ok: true, status: 200, data: { claims: {} } });

    const result = await syncPhotos();

    expect(result).toMatchObject({ checked: 2, stoppedOnBudget: false });
  });
});

describe("syncPhotos : suites de la revue Codex", () => {
  const HTML_INTERSTITIAL = Buffer.from(
    "<!DOCTYPE html><html>Vérification en cours</html>".padEnd(5000)
  );

  afterEach(() => {
    delete process.env.BLOB_READ_WRITE_TOKEN;
  });

  // A 200 anti-bot page is not evidence that the source has no portrait.
  it("keeps a working photo and its copy when the source answers an HTML page", async () => {
    h.findMany.mockResolvedValue([
      politician({ blobPhotoUrl: "https://abc.public.blob.vercel-storage.com/politicians/pol-1" }),
    ]);
    sources({ nossenateurs: HTML_INTERSTITIAL });

    await syncPhotos({ validateExisting: true });

    for (const [args] of h.update.mock.calls) {
      expect(args.data).not.toHaveProperty("photoUrl");
      expect(args.data).not.toHaveProperty("blobPhotoUrl");
    }
  });

  it("refreshes the profile documents of the politicians it changed", async () => {
    h.findMany.mockResolvedValue([politician()]);
    sources({ nossenateurs: photo() });

    await syncPhotos({ validateExisting: true });

    expect(h.requestProfileRefresh).toHaveBeenCalledWith(
      { politicianIds: ["pol-1"] },
      "sync:photos"
    );
  });

  it("aborts instead of storing a photo without its copy when a token is set", async () => {
    process.env.BLOB_READ_WRITE_TOKEN = "token";
    h.findMany.mockResolvedValue([politician()]);
    sources({ nossenateurs: NOSSENATEURS_PLACEHOLDER, "Jeanne_Martin.jpg": photo() });
    h.uploadSourcePhotoCopy.mockRejectedValue(new Error("expired token"));

    const result = await syncPhotos({ validateExisting: true });

    expect(result.success).toBe(false);
    for (const [args] of h.update.mock.calls) expect(args.data).not.toHaveProperty("photoUrl");
  });
});

// NosDéputés and NosSénateurs stopped answering reliably in November 2026 (#1440):
// a current MP without an official id must fall through to Wikidata, never query them.
describe("syncPhotos : sources retirées", () => {
  it("never queries nosdeputes.fr or nossenateurs.fr for a current MP", async () => {
    h.findMany.mockResolvedValue([
      politician({
        photoUrl: null,
        photoSource: null,
        mandates: [
          { type: "DEPUTE", isCurrent: true },
          { type: "SENATEUR", isCurrent: true },
        ],
      }),
    ]);
    // Wikidata (higher priority) has no photo: only the retired sources would answer.
    sources({ nosdeputes: photo(), nossenateurs: photo() });

    await syncPhotos();

    const queried = h.getBuffer.mock.calls.map(([url]) => String(url));
    expect(queried.some((u) => /nosdeputes|nossenateurs/.test(u))).toBe(false);
    for (const [args] of h.update.mock.calls) expect(args.data).not.toHaveProperty("photoUrl");
  });
});

describe("syncPhotos lease", () => {
  it("does nothing while another photo sync holds the lease", async () => {
    h.lockFree = false;
    h.findMany.mockResolvedValue([politician()]);

    const result = await syncPhotos({ validateExisting: true });

    expect(result).toMatchObject({ success: true, checked: 0, skippedAlreadyRunning: true });
    expect(h.findMany).not.toHaveBeenCalled();
    expect(h.update).not.toHaveBeenCalled();
    expect(h.uploadSourcePhotoCopy).not.toHaveBeenCalled();
    expect(h.requestProfileRefresh).not.toHaveBeenCalled();
  });
});
