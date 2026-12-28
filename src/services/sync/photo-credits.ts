import { db } from "@/lib/db";
import { fetchCommonsCredits } from "@/lib/api/commons";
import {
  commonsFilenameFromUrl,
  creditColumns,
  creditForPhoto,
  type PhotoCredit,
} from "@/lib/photos/commons-credit";
import { createSyncLogger } from "@/lib/sync/logger";

const log = createSyncLogger("photo-credits");

/**
 * Bound of one run. Measured on 2026-12-28: a few hundred Commons portraits in production, so one
 * run covers them all; past this bound the rest waits for the next run.
 */
export const PHOTO_CREDITS_MAX_ROWS = 5_000;

export interface PhotoCreditsResult {
  /** Commons portraits whose stored credit is missing or names another file. */
  toCredit: number;
  credited: number;
  /** Files Commons gave no licence name for: shown without credit, to check by hand. */
  withoutLicense: string[];
  /** A sample of what would be written, for the preview. */
  sample: Array<{ slug: string; credit: PhotoCredit }>;
  errors: string[];
}

/**
 * Fills the credit (author, licence, file page) of every Commons portrait that lacks it or keeps
 * the credit of a previous file (#1671). Rows already credited for their file are not read again:
 * a second run with the same photos fetches and writes nothing.
 */
export async function syncPhotoCredits(
  options: { dryRun?: boolean; limit?: number } = {}
): Promise<PhotoCreditsResult> {
  const { dryRun = false, limit = PHOTO_CREDITS_MAX_ROWS } = options;
  const result: PhotoCreditsResult = {
    toCredit: 0,
    credited: 0,
    withoutLicense: [],
    sample: [],
    errors: [],
  };

  const rows = await db.politician.findMany({
    where: { photoUrl: { startsWith: "https://upload.wikimedia.org/wikipedia/commons/" } },
    select: {
      id: true,
      slug: true,
      photoUrl: true,
      photoAuthor: true,
      photoLicense: true,
      photoLicenseUrl: true,
      photoPageUrl: true,
    },
    orderBy: { id: "asc" },
    take: limit,
  });

  const pending = rows.flatMap((row) => {
    const filename = commonsFilenameFromUrl(row.photoUrl);
    return filename && !creditForPhoto(row) ? [{ ...row, filename }] : [];
  });
  result.toCredit = pending.length;
  log.info(`${rows.length} portraits Commons lus, ${pending.length} sans crédit à jour`);
  if (pending.length === 0) return result;

  let credits: Map<string, PhotoCredit>;
  try {
    credits = await fetchCommonsCredits(pending.map((row) => row.filename));
  } catch (error) {
    result.errors.push(`Lecture de Commons impossible : ${String(error)}`);
    return result;
  }

  for (const row of pending) {
    const credit = credits.get(row.filename);
    if (!credit) {
      result.withoutLicense.push(row.filename);
      continue;
    }
    if (result.sample.length < 10) result.sample.push({ slug: row.slug, credit });
    if (dryRun) {
      result.credited++;
      continue;
    }
    try {
      await db.politician.update({ where: { id: row.id }, data: creditColumns(credit) });
      result.credited++;
    } catch (error) {
      result.errors.push(`${row.slug} : ${String(error)}`);
    }
  }

  // No profile recompute: the document does not carry the credit, so a recompute would find it
  // unchanged and purge nothing. The page reads the credit under the `synced` profile and shows
  // it within a day. A new photo written by `sync:photos` changes the document and is purged.
  return result;
}
