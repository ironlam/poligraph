import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import { creditForPhoto, type PhotoCredit } from "@/lib/photos/commons-credit";

/**
 * Credit of the portrait shown on a profile (#1671), or null. Read live, beside the profile
 * snapshot, so the document and its write points stay as they are. Cached under the profile's
 * own tag: a new photo changes the document, whose recompute purges the tag; a credit filled
 * later for the same photo shows when the `synced` entry expires.
 */
export async function getPoliticianPhotoCredit(
  politicianId: string,
  slug: string
): Promise<PhotoCredit | null> {
  "use cache";
  cacheTag(`politician:${slug}`);
  cacheLife("synced");

  const row = await db.politician.findUnique({
    where: { id: politicianId },
    select: {
      photoUrl: true,
      photoSource: true,
      photoAuthor: true,
      photoLicense: true,
      photoLicenseUrl: true,
      photoPageUrl: true,
    },
  });
  return row ? creditForPhoto(row) : null;
}
