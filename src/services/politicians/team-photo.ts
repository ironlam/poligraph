import sharp from "sharp";
import { db } from "@/lib/db";
import { invalidateEntity } from "@/lib/cache";
import { uploadSourcePhotoCopy } from "@/lib/photos/blob";
import {
  TEAM_PHOTO_SOURCE,
  checkTeamPhoto,
  teamCreditColumns,
  type TeamPhotoFields,
} from "@/lib/photos/team-photo";
import { requestProfileRefresh } from "@/lib/politicians/profile-snapshot/request";
import { invalidatePresidentialCandidacyTags } from "@/lib/presidentielle/candidacy-cache";

export type SetTeamPhotoResult =
  | { ok: true; photoUrl: string }
  | { ok: false; status: 400 | 404; error: string };

interface SetTeamPhotoInput {
  politicianId: string;
  buffer: Buffer;
  fields: TeamPhotoFields;
  meta: { ip: string | null; userAgent: string | null };
}

async function widthOf(buffer: Buffer): Promise<number | undefined> {
  try {
    return (await sharp(buffer).metadata()).width;
  } catch {
    return undefined;
  }
}

/**
 * Give a profile the portrait its candidate's team sent, credited to its photographer.
 *
 * The file is stored on Blob and becomes both `photoUrl` and `blobPhotoUrl`: there is no outside
 * source to fetch again. The agreement (day, where it was given) goes to the audit log, which is
 * where the proof is looked for if the use of the photo is ever questioned.
 */
export async function setTeamPhoto(input: SetTeamPhotoInput): Promise<SetTeamPhotoResult> {
  const { politicianId, buffer, fields, meta } = input;

  const politician = await db.politician.findUnique({
    where: { id: politicianId },
    select: { id: true, slug: true, photoUrl: true, photoSource: true },
  });
  if (!politician) return { ok: false, status: 404, error: "Politique non trouvé" };

  const check = checkTeamPhoto(buffer, await widthOf(buffer));
  if (!check.ok) return { ok: false, status: 400, error: check.reason };

  const url = await uploadSourcePhotoCopy(politician.id, buffer, check.contentType);

  // The portrait and the proof of its agreement are written together, or neither is.
  await db.$transaction(async (tx) => {
    await tx.politician.update({
      where: { id: politician.id },
      data: {
        photoUrl: url,
        blobPhotoUrl: url,
        photoSource: TEAM_PHOTO_SOURCE,
        photoCheckedAt: new Date(),
        ...teamCreditColumns(fields.photographer),
      },
    });

    await tx.auditLog.create({
      data: {
        action: "UPDATE",
        entityType: "Politician",
        entityId: politician.id,
        changes: {
          teamPhoto: {
            photoUrl: url,
            photographer: fields.photographer,
            agreementDate: fields.agreementDate,
            agreementReference: fields.agreementReference,
          },
          previousPhoto: { photoUrl: politician.photoUrl, photoSource: politician.photoSource },
        },
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      },
    });
  });

  // One candidacy per presidential election at most: the bound is never reached.
  const candidacies = await db.candidacy.findMany({
    where: { politicianId: politician.id, election: { type: "PRESIDENTIELLE" } },
    select: { electionId: true },
    orderBy: { id: "asc" },
    take: 20,
  });

  invalidateEntity("politician", politician.slug);
  await requestProfileRefresh({ politicianIds: [politician.id] }, "admin:photo-equipe");
  for (const electionId of new Set(candidacies.map((c) => c.electionId))) {
    invalidatePresidentialCandidacyTags(electionId);
  }

  return { ok: true, photoUrl: url };
}
