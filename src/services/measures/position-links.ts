import { db, type DbTransactionClient } from "@/lib/db";
import { invalidateMeasurePages } from "@/lib/measures/cache";
import { MeasureValidationError } from "@/lib/measures/errors";
import { lockMeasure } from "@/lib/measures/lock";
import { orderMeasurePair } from "@/lib/measures/position-links";

/**
 * MeasurePositionLink: two published measures of ONE candidacy that take different positions on the
 * same subject, shown on each other's page under « Autre position sur ce sujet ».
 *
 * Written by a reviewer only, never by a script that decides alone or by a score: saying that two
 * wordings diverge is an editorial statement about a person. The link states nothing about which one
 * prevails. A candidate who clearly changed their mind gets a new revision instead of a link
 * (docs/editorial/candidatures-et-mesures.md).
 *
 * The link targets the two REVISIONS the reviewer read. When either measure is reworded, the public
 * page stops showing it until someone confirms it against the new wording.
 */

type SeenPair = {
  measureId: string;
  /** Published revision of `measureId` on the screen of the reviewer. */
  revisionId: string;
  otherMeasureId: string;
  otherRevisionId: string;
};

export type CreateMeasurePositionLinkInput = SeenPair & {
  rationale: string;
  reviewedBy: string;
};

/** Locks both rows in a stable order, so two reviewers linking the same pair cannot deadlock. */
async function lockPair(tx: DbTransactionClient, ids: [string, string]): Promise<void> {
  await lockMeasure(tx, ids[0]);
  await lockMeasure(tx, ids[1]);
}

/** Re-reads both measures under the lock and refuses anything the public could not see. */
async function assertLinkable(tx: DbTransactionClient, pair: SeenPair): Promise<void> {
  const rows = await tx.measure.findMany({
    where: { id: { in: [pair.measureId, pair.otherMeasureId] } },
    select: {
      id: true,
      candidacyId: true,
      publicationStatus: true,
      publishedRevisionId: true,
      withdrawnAt: true,
    },
  });
  const measure = rows.find((row) => row.id === pair.measureId);
  const other = rows.find((row) => row.id === pair.otherMeasureId);
  if (!measure || !other)
    throw new MeasureValidationError("L'une des deux mesures est introuvable");
  if (measure.candidacyId === null || measure.candidacyId !== other.candidacyId) {
    throw new MeasureValidationError("Les deux mesures doivent appartenir à la même candidature");
  }
  for (const row of [measure, other]) {
    if (row.publicationStatus !== "PUBLISHED" || !row.publishedRevisionId || row.withdrawnAt) {
      throw new MeasureValidationError("Les deux mesures doivent être publiées et non retirées");
    }
  }
  if (
    measure.publishedRevisionId !== pair.revisionId ||
    other.publishedRevisionId !== pair.otherRevisionId
  ) {
    throw new MeasureValidationError(
      "Le texte d'une des deux mesures a changé depuis l'affichage. Recharger la page et relire."
    );
  }
}

/** Revision columns follow the measure columns, whichever side the reviewer started from. */
function revisionColumns(pair: SeenPair, firstMeasureId: string) {
  return pair.measureId === firstMeasureId
    ? { firstRevisionId: pair.revisionId, secondRevisionId: pair.otherRevisionId }
    : { firstRevisionId: pair.otherRevisionId, secondRevisionId: pair.revisionId };
}

export async function createMeasurePositionLink(
  input: CreateMeasurePositionLinkInput
): Promise<{ id: string }> {
  const rationale = input.rationale.trim();
  if (rationale === "") throw new MeasureValidationError("La justification est obligatoire");
  if (input.measureId === input.otherMeasureId) {
    throw new MeasureValidationError("Une mesure ne peut pas être reliée à elle-même");
  }
  const [firstMeasureId, secondMeasureId] = orderMeasurePair(input.measureId, input.otherMeasureId);

  const link = await db.$transaction(async (tx: DbTransactionClient) => {
    await lockPair(tx, [firstMeasureId, secondMeasureId]);
    await assertLinkable(tx, input);

    const existing = await tx.measurePositionLink.count({
      where: { firstMeasureId, secondMeasureId },
    });
    if (existing > 0) throw new MeasureValidationError("Ces deux mesures sont déjà reliées");

    const created = await tx.measurePositionLink.create({
      data: {
        firstMeasureId,
        secondMeasureId,
        ...revisionColumns(input, firstMeasureId),
        rationale,
        reviewedBy: input.reviewedBy,
        checkedAt: new Date(),
      },
      select: { id: true },
    });
    await tx.auditLog.create({
      data: {
        action: "CREATE_MEASURE_POSITION_LINK",
        entityType: "MeasurePositionLink",
        entityId: created.id,
        changes: { firstMeasureId, secondMeasureId, rationale },
        userId: input.reviewedBy,
      },
    });
    return created;
  });

  invalidateMeasurePages([firstMeasureId, secondMeasureId]);
  return link;
}

/** Re-validates a link after a rewording: it now targets the two wordings the reviewer just read. */
export async function confirmMeasurePositionLink(
  input: SeenPair & { linkId: string; reviewedBy: string }
): Promise<void> {
  const [firstMeasureId, secondMeasureId] = orderMeasurePair(input.measureId, input.otherMeasureId);

  await db.$transaction(async (tx: DbTransactionClient) => {
    await lockPair(tx, [firstMeasureId, secondMeasureId]);
    const link = await tx.measurePositionLink.findUnique({
      where: { id: input.linkId },
      select: {
        firstMeasureId: true,
        secondMeasureId: true,
        firstRevisionId: true,
        secondRevisionId: true,
      },
    });
    if (link?.firstMeasureId !== firstMeasureId || link.secondMeasureId !== secondMeasureId) {
      throw new MeasureValidationError("Ce lien n'existe plus");
    }
    await assertLinkable(tx, input);

    const revisions = revisionColumns(input, firstMeasureId);
    await tx.measurePositionLink.update({
      where: { id: input.linkId },
      data: { ...revisions, reviewedBy: input.reviewedBy, checkedAt: new Date() },
    });
    await tx.auditLog.create({
      data: {
        action: "CONFIRM_MEASURE_POSITION_LINK",
        entityType: "MeasurePositionLink",
        entityId: input.linkId,
        changes: {
          from: { firstRevisionId: link.firstRevisionId, secondRevisionId: link.secondRevisionId },
          to: revisions,
        },
        userId: input.reviewedBy,
      },
    });
  });

  invalidateMeasurePages([firstMeasureId, secondMeasureId]);
}

export async function deleteMeasurePositionLink(input: {
  linkId: string;
  deletedBy: string;
}): Promise<{ measureIds: [string, string] }> {
  const measureIds = await db.$transaction(async (tx: DbTransactionClient) => {
    // `deleteMany` and not `delete`: a double click must read as "already gone", not as a crash.
    const link = await tx.measurePositionLink.findUnique({
      where: { id: input.linkId },
      select: { firstMeasureId: true, secondMeasureId: true, rationale: true },
    });
    const { count } = await tx.measurePositionLink.deleteMany({ where: { id: input.linkId } });
    if (!link || count === 0) throw new MeasureValidationError("Ce lien n'existe plus");
    await tx.auditLog.create({
      data: {
        action: "DELETE_MEASURE_POSITION_LINK",
        entityType: "MeasurePositionLink",
        entityId: input.linkId,
        changes: link,
        userId: input.deletedBy,
      },
    });
    return [link.firstMeasureId, link.secondMeasureId] as [string, string];
  });

  invalidateMeasurePages(measureIds);
  return { measureIds };
}
