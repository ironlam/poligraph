import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  findUnique: vi.fn(),
  update: vi.fn(),
  auditCreate: vi.fn(),
  candidacies: vi.fn(),
  upload: vi.fn(),
  width: vi.fn(),
  invalidateEntity: vi.fn(),
  refresh: vi.fn(),
  invalidateCandidacies: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    politician: { findUnique: h.findUnique },
    $transaction: async (callback: (tx: unknown) => unknown) =>
      callback({ politician: { update: h.update }, auditLog: { create: h.auditCreate } }),
    candidacy: { findMany: h.candidacies },
  },
}));
vi.mock("sharp", () => ({ default: () => ({ metadata: async () => ({ width: h.width() }) }) }));
vi.mock("@/lib/photos/blob", () => ({ uploadSourcePhotoCopy: h.upload }));
vi.mock("@/lib/cache", () => ({ invalidateEntity: h.invalidateEntity }));
vi.mock("@/lib/politicians/profile-snapshot/request", () => ({ requestProfileRefresh: h.refresh }));
vi.mock("@/lib/presidentielle/candidacy-cache", () => ({
  invalidatePresidentialCandidacyTags: h.invalidateCandidacies,
}));

import { setTeamPhoto } from "../team-photo";

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(4096)]);
const BLOB = "https://abc.public.blob.vercel-storage.com/politicians/pol-1-Xy7";
const fields = {
  photographer: "Delphine Herbin",
  agreementDate: "2026-12-30",
  agreementReference: "Courriel de contact@exemple.fr du 30/12/2026",
};
const meta = { ip: "127.0.0.1", userAgent: "test" };

beforeEach(() => {
  vi.clearAllMocks();
  h.findUnique.mockResolvedValue({
    id: "pol-1",
    slug: "benoit-mathieu",
    photoUrl: null,
    photoSource: null,
  });
  h.width.mockReturnValue(1200);
  h.upload.mockResolvedValue(BLOB);
  h.candidacies.mockResolvedValue([{ electionId: "pres-2027" }]);
});

describe("setTeamPhoto", () => {
  it("enregistre la photo, son crédit, la preuve d'accord et rafraîchit les pages", async () => {
    const result = await setTeamPhoto({ politicianId: "pol-1", buffer: JPEG, fields, meta });

    expect(result).toEqual({ ok: true, photoUrl: BLOB });
    expect(h.upload).toHaveBeenCalledWith("pol-1", JPEG, "image/jpeg");
    expect(h.update.mock.calls[0]![0].data).toMatchObject({
      photoUrl: BLOB,
      blobPhotoUrl: BLOB,
      photoSource: "equipe-campagne",
      photoAuthor: "Delphine Herbin",
      photoLicense: "avec l'accord de l'équipe",
      photoPageUrl: null,
    });
    expect(h.auditCreate.mock.calls[0]![0].data.changes.teamPhoto).toMatchObject({
      agreementDate: "2026-12-30",
      agreementReference: fields.agreementReference,
    });
    expect(h.invalidateEntity).toHaveBeenCalledWith("politician", "benoit-mathieu");
    expect(h.refresh).toHaveBeenCalledWith({ politicianIds: ["pol-1"] }, "admin:photo-equipe");
    expect(h.invalidateCandidacies).toHaveBeenCalledWith("pres-2027");
  });

  it("refuse une photo trop petite sans rien écrire", async () => {
    h.width.mockReturnValue(200);

    const result = await setTeamPhoto({ politicianId: "pol-1", buffer: JPEG, fields, meta });

    expect(result).toMatchObject({ ok: false, status: 400 });
    expect(h.upload).not.toHaveBeenCalled();
    expect(h.update).not.toHaveBeenCalled();
    expect(h.auditCreate).not.toHaveBeenCalled();
  });

  it("répond 404 pour une fiche inconnue", async () => {
    h.findUnique.mockResolvedValue(null);

    const result = await setTeamPhoto({ politicianId: "x", buffer: JPEG, fields, meta });

    expect(result).toMatchObject({ ok: false, status: 404 });
    expect(h.upload).not.toHaveBeenCalled();
  });
});
