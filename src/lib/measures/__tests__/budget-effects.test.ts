import { beforeEach, describe, expect, it, vi } from "vitest";
import { MeasureValidationError } from "@/lib/measures/errors";

const mocks = vi.hoisted(() => ({
  findRevision: vi.fn(),
  findAuditLogs: vi.fn(),
  transaction: vi.fn(),
  callMistral: vi.fn(),
  extractMistralText: vi.fn(),
  parseMistralJSON: vi.fn(),
  invalidateMeasureTags: vi.fn(),
  findRevisionInTransaction: vi.fn(),
  updateEffects: vi.fn(),
  createEffects: vi.fn(),
  upsertEffect: vi.fn(),
  deleteEffect: vi.fn(),
  createAudit: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    measureRevision: { findUnique: mocks.findRevision },
    auditLog: { findMany: mocks.findAuditLogs },
    $transaction: mocks.transaction,
  },
}));
vi.mock("@/lib/api/mistral", () => ({
  callMistral: mocks.callMistral,
  extractMistralText: mocks.extractMistralText,
  parseMistralJSON: mocks.parseMistralJSON,
}));
vi.mock("@/lib/measures/cache", () => ({
  invalidateMeasureTags: mocks.invalidateMeasureTags,
}));

const transactionClient = {
  measureRevision: { findUnique: mocks.findRevisionInTransaction },
  measureBudgetEffect: {
    updateMany: mocks.updateEffects,
    createMany: mocks.createEffects,
    upsert: mocks.upsertEffect,
    delete: mocks.deleteEffect,
  },
  auditLog: { create: mocks.createAudit },
};

const TEXT =
  "Investir 12 milliards d’euros par an dans le rail, dont 500 millions d’euros pour les petites lignes.";

async function subject() {
  return import("../budget-effects");
}

describe("étiquette d’effet budgétaire déclaré", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.transaction.mockImplementation(
      async (callback: (tx: typeof transactionClient) => unknown) => callback(transactionClient)
    );
    mocks.findRevision.mockResolvedValue({ id: "rev-1", text: TEXT, budgetEffect: null });
    mocks.findRevisionInTransaction.mockResolvedValue({
      id: "rev-1",
      text: TEXT,
      discardedAt: null,
      supersededAt: null,
      rejectedAt: null,
      measure: { id: "m-1", electionId: "e-1" },
      budgetEffect: null,
    });
    mocks.callMistral.mockResolvedValue({ model: "mistral-small-2506", choices: [] });
    mocks.extractMistralText.mockReturnValue("{}");
    // First reading (nature and amount), then the cross-check, which answers by letter.
    mocks.parseMistralJSON.mockImplementation(() =>
      mocks.parseMistralJSON.mock.calls.length % 2 === 1
        ? { nature: "DEPENSE_NOUVELLE", amountIndex: 0, period: "CUMULE" }
        : { answer: "A" }
    );
    mocks.updateEffects.mockResolvedValue({ count: 0 });
    mocks.createEffects.mockResolvedValue({ count: 1 });
  });

  describe("normalizeBudgetEffect", () => {
    it("retire le montant et la durée d’un montant de référence", async () => {
      const { normalizeBudgetEffect } = await subject();
      expect(
        normalizeBudgetEffect({
          nature: "MONTANT_DE_REFERENCE",
          amountEuros: 1_600,
          period: "PAR_AN",
        })
      ).toEqual({ nature: "MONTANT_DE_REFERENCE", amountEuros: null, period: "NON_PRECISEE" });
    });

    it.each([0, -5, 1.5, 6_000_000_000_000])("refuse le montant %s", async (amountEuros) => {
      const { normalizeBudgetEffect } = await subject();
      expect(() =>
        normalizeBudgetEffect({ nature: "ECONOMIE", amountEuros, period: "CUMULE" })
      ).toThrow(MeasureValidationError);
    });

    it("refuse une nature ou une durée hors liste", async () => {
      const { normalizeBudgetEffect } = await subject();
      expect(() =>
        normalizeBudgetEffect({
          nature: "COUT_REEL" as never,
          amountEuros: null,
          period: "PAR_AN",
        })
      ).toThrow("Nature");
      expect(() =>
        normalizeBudgetEffect({
          nature: "ECONOMIE",
          amountEuros: null,
          period: "PAR_MOIS" as never,
        })
      ).toThrow("Durée");
    });
  });

  describe("proposeMeasureBudgetEffect", () => {
    it("n’interroge pas le modèle pour un texte sans montant en euros", async () => {
      mocks.findRevision.mockResolvedValue({
        id: "rev-1",
        text: "Rouvrir les petites lignes ferroviaires.",
        budgetEffect: null,
      });
      const { proposeMeasureBudgetEffect } = await subject();

      await expect(proposeMeasureBudgetEffect("rev-1")).resolves.toEqual({
        revisionId: "rev-1",
        outcome: "NO_AMOUNT",
      });
      expect(mocks.callMistral).not.toHaveBeenCalled();
      expect(mocks.transaction).not.toHaveBeenCalled();
    });

    it("ne touche pas à une étiquette déjà validée", async () => {
      mocks.findRevision.mockResolvedValue({
        id: "rev-1",
        text: TEXT,
        budgetEffect: { status: "APPROVED" },
      });
      const { proposeMeasureBudgetEffect } = await subject();

      await expect(proposeMeasureBudgetEffect("rev-1")).resolves.toMatchObject({
        outcome: "ALREADY_REVIEWED",
      });
      expect(mocks.callMistral).not.toHaveBeenCalled();
    });

    it("enregistre une suggestion dont le montant vient du texte, avec sa trace", async () => {
      const { proposeMeasureBudgetEffect } = await subject();

      await expect(proposeMeasureBudgetEffect("rev-1", { proposedBy: "admin" })).resolves.toEqual({
        revisionId: "rev-1",
        outcome: "SUGGESTED",
        // « par an » is read in the text: the duration the model answered is ignored.
        suggestion: { nature: "DEPENSE_NOUVELLE", amountEuros: 12_000_000_000, period: "PAR_AN" },
        concordant: true,
      });

      expect(mocks.createEffects).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            revisionId: "rev-1",
            nature: "DEPENSE_NOUVELLE",
            amountEuros: BigInt(12_000_000_000),
            period: "PAR_AN",
            status: "SUGGESTED",
            method: "AI_DOUBLE_CHECKED",
            classifierVersion: "mistral-small-2506:v2",
          }),
        ],
        skipDuplicates: true,
      });
      expect(mocks.createAudit).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: "PROPOSE_BUDGET_EFFECT",
          entityType: "MeasureRevision",
          entityId: "rev-1",
          userId: "admin",
        }),
      });
    });

    it("ignore un numéro de montant qui ne désigne rien dans le texte", async () => {
      mocks.parseMistralJSON.mockReturnValue({
        nature: "DEPENSE_NOUVELLE",
        amountIndex: 7,
        period: "PAR_AN",
      });
      const { proposeMeasureBudgetEffect } = await subject();

      await expect(proposeMeasureBudgetEffect("rev-1")).resolves.toMatchObject({
        outcome: "SUGGESTED",
        suggestion: { amountEuros: null },
      });
    });

    it("n’accepte jamais un montant écrit par le modèle", async () => {
      mocks.parseMistralJSON.mockReturnValue({
        nature: "DEPENSE_NOUVELLE",
        amountIndex: 0,
        amountEuros: 99_000_000_000,
        period: "PAR_AN",
      });
      const { proposeMeasureBudgetEffect } = await subject();

      await expect(proposeMeasureBudgetEffect("rev-1")).resolves.toMatchObject({
        suggestion: { amountEuros: 12_000_000_000 },
      });
    });

    it("ne propose rien quand la nature rendue est hors liste", async () => {
      mocks.parseMistralJSON.mockReturnValue({ nature: "COUT_REEL", amountIndex: 0 });
      const { proposeMeasureBudgetEffect } = await subject();

      await expect(proposeMeasureBudgetEffect("rev-1")).resolves.toEqual({
        revisionId: "rev-1",
        outcome: "NO_ANSWER",
      });
      expect(mocks.transaction).not.toHaveBeenCalled();
    });

    it("ne marque pas concordante une proposition que la seconde lecture contredit", async () => {
      mocks.parseMistralJSON.mockImplementation(() =>
        mocks.parseMistralJSON.mock.calls.length % 2 === 1
          ? { nature: "DEPENSE_NOUVELLE", amountIndex: 0 }
          : { answer: "D" }
      );
      const { proposeMeasureBudgetEffect } = await subject();

      await expect(proposeMeasureBudgetEffect("rev-1")).resolves.toMatchObject({
        outcome: "SUGGESTED",
        concordant: false,
      });
      expect(mocks.createEffects).toHaveBeenCalledWith(
        expect.objectContaining({
          data: [expect.objectContaining({ method: "AI_ASSISTED", status: "SUGGESTED" })],
        })
      );
    });

    it("laisse la durée non précisée quand le texte n’en écrit aucune", async () => {
      mocks.findRevision.mockResolvedValue({
        id: "rev-1",
        text: "Créer une avance jeunesse de trois mille euros pour les jeunes de dix-huit à vingt-quatre ans.",
        budgetEffect: null,
      });
      const { proposeMeasureBudgetEffect } = await subject();

      await expect(proposeMeasureBudgetEffect("rev-1")).resolves.toMatchObject({
        suggestion: { amountEuros: 3_000, period: "NON_PRECISEE" },
      });
    });

    it("n’écrit rien en simulation", async () => {
      const { proposeMeasureBudgetEffect } = await subject();

      await expect(proposeMeasureBudgetEffect("rev-1", { dryRun: true })).resolves.toMatchObject({
        outcome: "SUGGESTED",
      });
      expect(mocks.transaction).not.toHaveBeenCalled();
    });

    it("laisse intacte une validation arrivée pendant l’analyse", async () => {
      mocks.updateEffects.mockResolvedValue({ count: 0 });
      mocks.createEffects.mockResolvedValue({ count: 0 });
      const { proposeMeasureBudgetEffect } = await subject();

      await expect(proposeMeasureBudgetEffect("rev-1")).resolves.toEqual({
        revisionId: "rev-1",
        outcome: "ALREADY_REVIEWED",
      });
      expect(mocks.updateEffects).toHaveBeenCalledWith(
        expect.objectContaining({ where: { revisionId: "rev-1", status: "SUGGESTED" } })
      );
      expect(mocks.createAudit).not.toHaveBeenCalled();
    });
  });

  describe("reviewMeasureBudgetEffect", () => {
    it("valide, trace l’avant et l’après, puis invalide le cache public", async () => {
      mocks.findRevisionInTransaction.mockResolvedValue({
        id: "rev-1",
        text: TEXT,
        discardedAt: null,
        supersededAt: null,
        rejectedAt: null,
        measure: { id: "m-1", electionId: "e-1" },
        budgetEffect: {
          nature: "DEPENSE_NOUVELLE",
          amountEuros: BigInt(500_000_000),
          period: "NON_PRECISEE",
          status: "SUGGESTED",
          method: "AI_ASSISTED",
        },
      });
      const { reviewMeasureBudgetEffect } = await subject();

      await reviewMeasureBudgetEffect({
        revisionId: "rev-1",
        nature: "DEPENSE_NOUVELLE",
        amountEuros: 12_000_000_000,
        period: "PAR_AN",
        reviewedBy: "admin",
        ipAddress: "203.0.113.8",
        userAgent: "vitest-agent",
      });

      expect(mocks.upsertEffect).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { revisionId: "rev-1" },
          update: expect.objectContaining({
            status: "APPROVED",
            amountEuros: BigInt(12_000_000_000),
            reviewedBy: "admin",
          }),
          create: expect.objectContaining({ method: "MANUAL", status: "APPROVED" }),
        })
      );
      expect(mocks.createAudit).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: "REVIEW_BUDGET_EFFECT",
          entityId: "rev-1",
          userId: "admin",
          ipAddress: "203.0.113.8",
          changes: {
            before: {
              nature: "DEPENSE_NOUVELLE",
              amountEuros: 500_000_000,
              period: "NON_PRECISEE",
              status: "SUGGESTED",
            },
            after: { nature: "DEPENSE_NOUVELLE", amountEuros: 12_000_000_000, period: "PAR_AN" },
          },
        }),
      });
      expect(mocks.invalidateMeasureTags).toHaveBeenCalledWith("m-1", "e-1");
    });

    it("refuse une mesure dont le texte ne cite aucun montant", async () => {
      mocks.findRevisionInTransaction.mockResolvedValue({
        id: "rev-1",
        text: "Rouvrir les petites lignes ferroviaires.",
        discardedAt: null,
        supersededAt: null,
        rejectedAt: null,
        measure: { id: "m-1", electionId: "e-1" },
        budgetEffect: null,
      });
      const { reviewMeasureBudgetEffect } = await subject();

      await expect(
        reviewMeasureBudgetEffect({
          revisionId: "rev-1",
          nature: "ECONOMIE",
          amountEuros: null,
          period: "NON_PRECISEE",
          reviewedBy: "admin",
        })
      ).rejects.toThrow("ne cite aucun montant");
      expect(mocks.upsertEffect).not.toHaveBeenCalled();
      expect(mocks.invalidateMeasureTags).not.toHaveBeenCalled();
    });

    it("refuse une révision qui n’est plus active", async () => {
      mocks.findRevisionInTransaction.mockResolvedValue({
        id: "rev-1",
        text: TEXT,
        discardedAt: null,
        supersededAt: new Date("2027-01-20T00:00:00.000Z"),
        rejectedAt: null,
        measure: { id: "m-1", electionId: "e-1" },
        budgetEffect: null,
      });
      const { reviewMeasureBudgetEffect } = await subject();

      await expect(
        reviewMeasureBudgetEffect({
          revisionId: "rev-1",
          nature: "ECONOMIE",
          amountEuros: null,
          period: "NON_PRECISEE",
          reviewedBy: "admin",
        })
      ).rejects.toThrow("plus active");
      expect(mocks.upsertEffect).not.toHaveBeenCalled();
    });

    it("refuse un montant invalide avant toute lecture", async () => {
      const { reviewMeasureBudgetEffect } = await subject();

      await expect(
        reviewMeasureBudgetEffect({
          revisionId: "rev-1",
          nature: "ECONOMIE",
          amountEuros: -1,
          period: "PAR_AN",
          reviewedBy: "admin",
        })
      ).rejects.toThrow(MeasureValidationError);
      expect(mocks.transaction).not.toHaveBeenCalled();
    });
  });

  describe("approveSuggestedBudgetEffects", () => {
    const SEEN_AT = "2027-01-10T08:00:00.000Z";
    const refs = (...ids: string[]) =>
      ids.map((revisionId) => ({ revisionId, proposedAt: SEEN_AT }));
    const suggested = (overrides: Record<string, unknown> = {}) => ({
      text: TEXT,
      discardedAt: null,
      supersededAt: null,
      rejectedAt: null,
      measure: { id: "m-1", electionId: "e-1" },
      budgetEffect: {
        nature: "DEPENSE_NOUVELLE",
        amountEuros: BigInt(12_000_000_000),
        period: "PAR_AN",
        status: "SUGGESTED",
        proposedAt: new Date(SEEN_AT),
      },
      ...overrides,
    });

    it("valide les propositions telles qu’elles sont en base, avec une trace par mesure", async () => {
      mocks.findRevisionInTransaction.mockResolvedValue(suggested());
      mocks.updateEffects.mockResolvedValue({ count: 1 });
      const { approveSuggestedBudgetEffects } = await subject();

      await expect(
        approveSuggestedBudgetEffects({
          suggestions: refs("rev-1", "rev-2", "rev-1"),
          reviewedBy: "admin",
        })
      ).resolves.toEqual({ approved: 2, skipped: 0 });

      expect(mocks.updateEffects).toHaveBeenCalledTimes(2);
      expect(mocks.updateEffects).toHaveBeenCalledWith({
        where: { revisionId: "rev-1", status: "SUGGESTED", proposedAt: new Date(SEEN_AT) },
        data: expect.objectContaining({ status: "APPROVED", reviewedBy: "admin" }),
      });
      expect(mocks.createAudit).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: "REVIEW_BUDGET_EFFECT",
          entityId: "rev-2",
          changes: expect.objectContaining({
            batch: true,
            after: { nature: "DEPENSE_NOUVELLE", amountEuros: 12_000_000_000, period: "PAR_AN" },
          }),
        }),
      });
      expect(mocks.invalidateMeasureTags).toHaveBeenCalledTimes(2);
    });

    it("laisse de côté ce qui n’est plus une proposition en attente", async () => {
      mocks.findRevisionInTransaction
        .mockResolvedValueOnce(
          suggested({
            budgetEffect: {
              nature: "ECONOMIE",
              amountEuros: null,
              period: "PAR_AN",
              status: "APPROVED",
              proposedAt: new Date(SEEN_AT),
            },
          })
        )
        .mockResolvedValueOnce(suggested({ budgetEffect: null }))
        .mockResolvedValueOnce(suggested({ supersededAt: new Date("2027-01-20T00:00:00.000Z") }))
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(suggested());
      // The last one is decided by someone else between the read and the write.
      mocks.updateEffects.mockResolvedValue({ count: 0 });
      const { approveSuggestedBudgetEffects } = await subject();

      await expect(
        approveSuggestedBudgetEffects({
          suggestions: refs("a", "b", "c", "d", "e"),
          reviewedBy: "admin",
        })
      ).resolves.toEqual({ approved: 0, skipped: 5 });
      expect(mocks.updateEffects).toHaveBeenCalledTimes(1);
      expect(mocks.createAudit).not.toHaveBeenCalled();
      expect(mocks.invalidateMeasureTags).not.toHaveBeenCalled();
    });

    it("laisse de côté une proposition recalculée depuis son affichage", async () => {
      const recomputed = suggested();
      recomputed.budgetEffect.proposedAt = new Date("2027-01-11T08:00:00.000Z");
      mocks.findRevisionInTransaction.mockResolvedValue(recomputed);
      const { approveSuggestedBudgetEffects } = await subject();

      await expect(
        approveSuggestedBudgetEffects({ suggestions: refs("rev-1"), reviewedBy: "admin" })
      ).resolves.toEqual({ approved: 0, skipped: 1 });
      expect(mocks.updateEffects).not.toHaveBeenCalled();
      expect(mocks.createAudit).not.toHaveBeenCalled();
    });

    it("refuse un lot vide ou trop grand avant toute lecture", async () => {
      const { approveSuggestedBudgetEffects, MAX_BUDGET_EFFECT_BATCH } = await subject();

      await expect(
        approveSuggestedBudgetEffects({ suggestions: [], reviewedBy: "admin" })
      ).rejects.toThrow(MeasureValidationError);
      await expect(
        approveSuggestedBudgetEffects({
          suggestions: refs(
            ...Array.from({ length: MAX_BUDGET_EFFECT_BATCH + 1 }, (_, index) => `r-${index}`)
          ),
          reviewedBy: "admin",
        })
      ).rejects.toThrow(MeasureValidationError);
      expect(mocks.transaction).not.toHaveBeenCalled();
    });
  });

  describe("removeMeasureBudgetEffect", () => {
    it("retire l’étiquette, trace le retrait et invalide le cache public", async () => {
      mocks.findRevisionInTransaction.mockResolvedValue({
        measure: { id: "m-1", electionId: "e-1" },
        budgetEffect: { nature: "ECONOMIE", status: "APPROVED" },
      });
      const { removeMeasureBudgetEffect } = await subject();

      await removeMeasureBudgetEffect({ revisionId: "rev-1", reviewedBy: "admin" });

      expect(mocks.deleteEffect).toHaveBeenCalledWith({ where: { revisionId: "rev-1" } });
      expect(mocks.createAudit).toHaveBeenCalledWith({
        data: expect.objectContaining({
          action: "REMOVE_BUDGET_EFFECT",
          changes: { nature: "ECONOMIE", status: "APPROVED" },
        }),
      });
      expect(mocks.invalidateMeasureTags).toHaveBeenCalledWith("m-1", "e-1");
    });

    it("signale une étiquette déjà retirée sans rien écrire", async () => {
      mocks.findRevisionInTransaction.mockResolvedValue({
        measure: { id: "m-1", electionId: "e-1" },
        budgetEffect: null,
      });
      const { removeMeasureBudgetEffect } = await subject();

      await expect(
        removeMeasureBudgetEffect({ revisionId: "rev-1", reviewedBy: "admin" })
      ).rejects.toThrow("déjà été retirée");
      expect(mocks.deleteEffect).not.toHaveBeenCalled();
      expect(mocks.createAudit).not.toHaveBeenCalled();
    });
  });
});
