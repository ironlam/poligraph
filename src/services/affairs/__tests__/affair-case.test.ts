import { describe, it, expect, vi, beforeEach } from "vitest";

// Dossier commun (#1479, lot 2). What matters: each gesture leaves its audit entry,
// joining a case never edits the fiche (no publication, no status, no updatedAt), and
// an affair never silently moves from one case to another.

const h = vi.hoisted(() => ({
  caseFindUnique: vi.fn(),
  caseFindMany: vi.fn(),
  caseCreate: vi.fn(),
  caseUpdate: vi.fn(),
  affairFindMany: vi.fn(),
  affairFindUnique: vi.fn(),
  affairUpdate: vi.fn(),
  executeRaw: vi.fn(),
  auditCreate: vi.fn(),
}));

vi.mock("@/lib/db", () => {
  const client = {
    affairCase: {
      findUnique: h.caseFindUnique,
      findMany: h.caseFindMany,
      create: h.caseCreate,
      update: h.caseUpdate,
    },
    affair: { findMany: h.affairFindMany, findUnique: h.affairFindUnique, update: h.affairUpdate },
    auditLog: { create: h.auditCreate },
    $executeRaw: h.executeRaw,
  };
  return { db: { ...client, $transaction: (fn: (tx: unknown) => unknown) => fn(client) } };
});

import {
  addAffairToCase,
  createAffairCase,
  groupAffairsInCase,
  removeAffairFromCase,
  updateAffairCase,
  AffairCaseError,
} from "@/services/affairs/affair-case";

const meta = { ip: "203.0.113.1", userAgent: "test" };

/** The values bound into each raw UPDATE: [caseId, affairId]. */
const rawWrites = () => h.executeRaw.mock.calls.map((c) => c.slice(1));
const auditChanges = () => h.auditCreate.mock.calls.map((c) => c[0].data.changes);

beforeEach(() => {
  vi.clearAllMocks();
  h.caseFindMany.mockResolvedValue([]);
  h.caseCreate.mockImplementation(async ({ data }) => ({ id: "case_1", ...data }));
  h.caseFindUnique.mockResolvedValue({ id: "case_1", title: "Ancien titre", summary: null });
});

describe("createAffairCase", () => {
  it("crée le dossier, rattache les fiches et trace chaque geste", async () => {
    h.affairFindMany.mockResolvedValue([
      { id: "a", caseId: null },
      { id: "b", caseId: null },
    ]);

    const result = await createAffairCase(
      { title: "Financement libyen de la campagne de 2007", affairIds: ["a", "b"] },
      meta
    );

    expect(result).toEqual({
      id: "case_1",
      slug: "financement-libyen-de-la-campagne-de-2007",
      added: ["a", "b"],
    });
    expect(rawWrites()).toEqual([
      ["case_1", "a"],
      ["case_1", "b"],
    ]);
    expect(h.auditCreate.mock.calls.map((c) => c[0].data.action)).toEqual([
      "CREATE",
      "UPDATE",
      "UPDATE",
    ]);
    expect(auditChanges().slice(1)).toEqual([{ addedAffairId: "a" }, { addedAffairId: "b" }]);
    for (const call of h.auditCreate.mock.calls) {
      expect(call[0].data).toMatchObject({ entityType: "AffairCase", entityId: "case_1" });
    }
  });

  it("ne passe jamais par affair.update, qui toucherait updatedAt et les champs de la fiche", async () => {
    h.affairFindMany.mockResolvedValue([{ id: "a", caseId: null }]);
    await createAffairCase({ title: "Dossier", affairIds: ["a"] }, meta);
    expect(h.affairUpdate).not.toHaveBeenCalled();
    expect(h.executeRaw.mock.calls[0]![0].join("?")).toBe(
      'UPDATE "Affair" SET "caseId" = ? WHERE "id" = ?'
    );
  });

  it("suffixe le slug quand il est déjà pris", async () => {
    h.caseFindMany.mockResolvedValue([{ slug: "dossier" }, { slug: "dossier-2" }]);
    const result = await createAffairCase({ title: "Dossier" }, meta);
    expect(result.slug).toBe("dossier-3");
  });

  it("refuse une fiche déjà rangée dans un autre dossier", async () => {
    h.affairFindMany.mockResolvedValue([{ id: "a", caseId: "autre" }]);
    await expect(
      createAffairCase({ title: "Dossier", affairIds: ["a"] }, meta)
    ).rejects.toMatchObject({ code: "AFFAIR_IN_OTHER_CASE" });
    expect(h.executeRaw).not.toHaveBeenCalled();
  });
});

describe("addAffairToCase / removeAffairFromCase", () => {
  it("n'écrit rien pour une fiche déjà dans le dossier", async () => {
    h.affairFindMany.mockResolvedValue([{ id: "a", caseId: "case_1" }]);
    await expect(addAffairToCase("case_1", "a", meta)).resolves.toEqual({ added: false });
    expect(h.executeRaw).not.toHaveBeenCalled();
    expect(h.auditCreate).not.toHaveBeenCalled();
  });

  it("refuse un dossier inconnu", async () => {
    h.caseFindUnique.mockResolvedValue(null);
    await expect(addAffairToCase("x", "a", meta)).rejects.toBeInstanceOf(AffairCaseError);
  });

  it("retire la fiche et trace le retrait", async () => {
    h.affairFindUnique.mockResolvedValue({ caseId: "case_1" });
    await removeAffairFromCase("case_1", "a", meta);
    expect(rawWrites()).toEqual([[null, "a"]]);
    expect(auditChanges()).toEqual([{ removedAffairId: "a" }]);
  });

  it("refuse de retirer une fiche d'un dossier qui n'est pas le sien", async () => {
    h.affairFindUnique.mockResolvedValue({ caseId: "autre" });
    await expect(removeAffairFromCase("case_1", "a", meta)).rejects.toMatchObject({
      code: "AFFAIR_NOT_IN_CASE",
    });
    expect(h.executeRaw).not.toHaveBeenCalled();
  });
});

describe("updateAffairCase", () => {
  it("renomme sans toucher au slug et garde l'ancien titre dans la trace", async () => {
    await updateAffairCase("case_1", { title: "Nouveau titre" }, meta);
    expect(h.caseUpdate).toHaveBeenCalledWith({
      where: { id: "case_1" },
      data: { title: "Nouveau titre" },
    });
    expect(auditChanges()).toEqual([{ title: { from: "Ancien titre", to: "Nouveau titre" } }]);
  });

  it("n'écrit rien quand rien ne change", async () => {
    await expect(updateAffairCase("case_1", { title: "Ancien titre" }, meta)).resolves.toEqual({
      changed: false,
    });
    expect(h.caseUpdate).not.toHaveBeenCalled();
    expect(h.auditCreate).not.toHaveBeenCalled();
  });
});

describe("groupAffairsInCase", () => {
  it("rejoint le seul dossier que l'une des fiches porte déjà", async () => {
    h.affairFindMany.mockResolvedValue([
      { id: "a", caseId: "case_9" },
      { id: "b", caseId: null },
    ]);
    const result = await groupAffairsInCase({ affairIds: ["a", "b"] }, meta);
    expect(result).toEqual({ caseId: "case_9", created: false, added: ["b"] });
    expect(h.caseCreate).not.toHaveBeenCalled();
  });

  it("refuse deux dossiers différents plutôt que d'en déplacer un", async () => {
    h.affairFindMany.mockResolvedValue([
      { id: "a", caseId: "case_1" },
      { id: "b", caseId: "case_2" },
    ]);
    await expect(groupAffairsInCase({ affairIds: ["a", "b"] }, meta)).rejects.toMatchObject({
      code: "SEVERAL_CASES",
    });
    expect(h.executeRaw).not.toHaveBeenCalled();
  });

  it("exige un titre pour créer un dossier", async () => {
    h.affairFindMany.mockResolvedValue([
      { id: "a", caseId: null },
      { id: "b", caseId: null },
    ]);
    await expect(groupAffairsInCase({ affairIds: ["a", "b"] }, meta)).rejects.toMatchObject({
      code: "TITLE_REQUIRED",
    });
  });

  it("crée le dossier avec le titre donné", async () => {
    h.affairFindMany.mockResolvedValue([
      { id: "a", caseId: null },
      { id: "b", caseId: null },
    ]);
    const result = await groupAffairsInCase(
      { affairIds: ["a", "b"], title: "Emplois fictifs" },
      meta
    );
    expect(result).toMatchObject({ caseId: "case_1", created: true, added: ["a", "b"] });
  });
});
