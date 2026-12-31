import { z } from "zod/v4";
import { TEAM_PHOTO_SOURCE, TEAM_PHOTO_TERMS } from "@/config/photos";
import { identifyPhoto } from "./source-photo";

/**
 * A portrait sent by a candidate's team, with their written agreement (no Commons file, no
 * official source). Used for presidential candidates without a free portrait: Poligraph asks the
 * team rather than reuse an image found online.
 *
 * The credit lives in the same columns as a Commons credit: `photoAuthor` is the photographer,
 * `photoLicense` says under which terms the photo is used, and there is no file page
 * (`photoPageUrl` null). The agreement itself (date, message it came in) is kept in the audit log.
 */

export { TEAM_PHOTO_SOURCE, TEAM_PHOTO_TERMS };

/**
 * Upper bound of the file. A Vercel Function refuses a request body above 4.5 MB: past this the
 * upload would fail with no message the admin can read.
 */
export const MAX_TEAM_PHOTO_BYTES = 4 * 1024 * 1024;

/** Below this width a portrait looks blurred on the profile header. */
export const MIN_TEAM_PHOTO_WIDTH = 400;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The text fields sent with the file. */
export const teamPhotoFieldsSchema = z.strictObject({
  photographer: z.string().trim().min(2).max(120),
  /** Day of the team's written agreement, YYYY-MM-DD, not in the future. */
  agreementDate: z
    .string()
    .regex(DAY)
    .refine((day) => !Number.isNaN(Date.parse(`${day}T00:00:00Z`)), "Date invalide")
    .refine(
      (day) => day <= new Date().toISOString().slice(0, 10),
      "La date de l'accord est dans le futur"
    ),
  /** Where the agreement can be found again: "courriel de presse@… du 05/01/2027". */
  agreementReference: z.string().trim().min(5).max(300),
});

export type TeamPhotoFields = z.infer<typeof teamPhotoFieldsSchema>;

export type TeamPhotoCheck = { ok: true; contentType: string } | { ok: false; reason: string };

/**
 * Accept the file as a portrait: a JPEG, PNG or WebP of a reasonable size. GIF is refused (an
 * animated avatar is never wanted). The width is read by the caller (sharp) and passed here, so
 * this stays a pure function.
 */
export function checkTeamPhoto(buffer: Buffer, width: number | undefined): TeamPhotoCheck {
  if (buffer.length > MAX_TEAM_PHOTO_BYTES) {
    return { ok: false, reason: "Fichier trop lourd (4 Mo au maximum)" };
  }
  const identified = identifyPhoto(buffer);
  if (!identified || identified.contentType === "image/gif") {
    return { ok: false, reason: "Le fichier doit être une photo JPEG, PNG ou WebP" };
  }
  if (!width || width < MIN_TEAM_PHOTO_WIDTH) {
    return {
      ok: false,
      reason: `Photo trop petite (${MIN_TEAM_PHOTO_WIDTH} pixels de large au minimum)`,
    };
  }
  return { ok: true, contentType: identified.contentType };
}

/** Credit columns of a team portrait. */
export function teamCreditColumns(photographer: string) {
  return {
    photoAuthor: photographer.trim(),
    photoLicense: TEAM_PHOTO_TERMS,
    photoLicenseUrl: null,
    photoPageUrl: null,
  };
}
