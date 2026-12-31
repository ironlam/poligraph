import { matchesHost } from "@/lib/url-host";
import { TEAM_PHOTO_SOURCE } from "@/config/photos";
import { institutionCreditFor } from "./institution-credit";

/**
 * Credit of a Wikimedia Commons portrait (#1671).
 *
 * The licences most portraits carry (CC BY, CC BY-SA, Art Libre) require naming the author and
 * the licence, with a link. Commons publishes both in the file's `extmetadata`. The credit is
 * stored on the profile beside `photoUrl` and shown only while it still describes that file.
 */

export interface PhotoCredit {
  /** Author as Commons renders it, as plain text. Null when the file names nobody. */
  author: string | null;
  /** Short licence name: "CC BY-SA 4.0", "Public domain". */
  license: string;
  licenseUrl: string | null;
  /**
   * The file's page on Commons, where the full terms are. Null for a portrait sent by a
   * candidate's team (`./team-photo`): it has no public page.
   */
  pageUrl: string | null;
}

const UPLOAD_HOST = "upload.wikimedia.org";
const COMMONS_PREFIX = "/wikipedia/commons/";
const MAX_TEXT = 200;

/**
 * Commons filename of a stored photo URL, underscored and decoded, or null when the URL is not a
 * Commons upload. Reads both shapes: `/thumb/a/ab/NAME/500px-NAME` and `/a/ab/NAME`.
 */
export function commonsFilenameFromUrl(url: string | null | undefined): string | null {
  if (!url || !matchesHost(url, UPLOAD_HOST)) return null;
  const { pathname } = new URL(url);
  if (!pathname.startsWith(COMMONS_PREFIX)) return null;
  const segments = pathname.slice(COMMONS_PREFIX.length).split("/");
  // thumb/a/ab/NAME/WIDTHpx-NAME  or  a/ab/NAME
  const name = segments[0] === "thumb" ? segments[3] : segments[2];
  if (!name) return null;
  try {
    return decodeURIComponent(name).replace(/ /g, "_");
  } catch {
    return null;
  }
}

/** Page of a Commons file: https://commons.wikimedia.org/wiki/File:NAME. */
export function commonsPageUrl(filename: string): string {
  return `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(filename.replace(/ /g, "_"))}`;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/**
 * Plain text of an `extmetadata` value. Commons serves HTML (an author is often a link to a user
 * page): tags are dropped, never rendered, so nothing from the file page reaches the markup.
 */
export function htmlToText(html: string): string {
  const text = html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
      if (code[0] === "#") {
        const n =
          code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
        return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : " ";
      }
      return ENTITIES[code.toLowerCase()] ?? match;
    })
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1).trimEnd()}…` : text;
}

function httpsOrNull(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

export type ExtMetadata = Record<string, { value?: unknown } | undefined>;

/** "Unknown", "Unknown author", "Auteur inconnu" in any case: an unknown author is not a name. */
const UNKNOWN_AUTHOR = /^(?:unknown(?: author)?|auteur inconnu|anonymous|anonyme)$/i;

/**
 * "Unknown author" inside a longer credit, repeated or after "Anonymous": "Anonymous Unknown author
 * (Keystone France)", "Unknown author Unknown author derivative work: X".
 */
const UNKNOWN_RUN = /\b(?:anonymous\s+)?unknown(?:\s+author)?(?:\s+unknown(?:\s+author)?)*\b/gi;

/**
 * Author as a credit can print it. Commons often repeats the author once per template on the
 * page ("Unknown author Unknown author"): a text made of the same words twice is kept once. An
 * unknown author is said in French, and only once.
 */
export function cleanAuthor(text: string | null): string | null {
  if (!text) return null;
  const words = text.split(" ");
  let author = text;
  if (words.length % 2 === 0) {
    const half = words.length / 2;
    const first = words.slice(0, half).join(" ");
    // One word twice may be a real name ("Jean Jean"): kept, unless it says the author is unknown.
    const repeated = first === words.slice(half).join(" ");
    if (repeated && (half > 1 || UNKNOWN_AUTHOR.test(first))) author = first;
  }
  if (UNKNOWN_AUTHOR.test(author)) return "auteur inconnu";
  return author.replace(UNKNOWN_RUN, "auteur inconnu");
}

function field(meta: ExtMetadata, key: string): string | null {
  const value = meta[key]?.value;
  if (typeof value !== "string") return null;
  const text = htmlToText(value);
  return text.length > 0 ? text : null;
}

/**
 * Credit from a file's `extmetadata`, or null without a licence name: a credit that cannot say
 * under which terms the photo is used is not one.
 *
 * `Attribution` is the wording the author asked for, when they asked for one; `Artist` otherwise.
 */
export function parseCommonsCredit(
  meta: ExtMetadata | null | undefined,
  filename: string
): PhotoCredit | null {
  if (!meta) return null;
  const license = field(meta, "LicenseShortName");
  if (!license) return null;
  const licenseUrlRaw = meta.LicenseUrl?.value;
  return {
    author: cleanAuthor(field(meta, "Attribution") ?? field(meta, "Artist")),
    license,
    licenseUrl: httpsOrNull(typeof licenseUrlRaw === "string" ? licenseUrlRaw.trim() : null),
    pageUrl: commonsPageUrl(filename),
  };
}

/** The four stored columns of a profile, with the photo they describe and its source. */
export interface StoredPhotoCredit {
  photoUrl: string | null;
  photoSource?: string | null;
  photoAuthor: string | null;
  photoLicense: string | null;
  photoLicenseUrl: string | null;
  photoPageUrl: string | null;
}

/**
 * The credit to show for a profile, or null: a team portrait's stored credit, an official
 * portrait's institution (from its host), or a Commons credit. The Commons one is shown only when
 * it names the file the profile shows: another sync can replace `photoUrl` without touching these
 * columns.
 */
export function creditForPhoto(row: StoredPhotoCredit): PhotoCredit | null {
  if (row.photoSource === TEAM_PHOTO_SOURCE) return teamCredit(row);
  const institution = institutionCreditFor(row.photoUrl);
  if (institution) return { author: null, license: institution, licenseUrl: null, pageUrl: null };
  const filename = commonsFilenameFromUrl(row.photoUrl);
  if (!filename || !row.photoLicense || !row.photoPageUrl) return null;
  if (row.photoPageUrl !== commonsPageUrl(filename)) return null;
  return {
    author: row.photoAuthor,
    license: row.photoLicense,
    licenseUrl: httpsOrNull(row.photoLicenseUrl),
    pageUrl: row.photoPageUrl,
  };
}

/**
 * Credit of a portrait sent by a candidate's team: the photographer and the terms of use, no file
 * page. Any writer that replaces the photo sets another `photoSource`, which hides the credit.
 */
function teamCredit(row: StoredPhotoCredit): PhotoCredit | null {
  if (!row.photoUrl || !row.photoAuthor || !row.photoLicense) return null;
  return { author: row.photoAuthor, license: row.photoLicense, licenseUrl: null, pageUrl: null };
}

/** Columns to write for a credit, or to clear when there is none. */
export function creditColumns(credit: PhotoCredit | null) {
  return {
    photoAuthor: credit?.author ?? null,
    photoLicense: credit?.license ?? null,
    photoLicenseUrl: credit?.licenseUrl ?? null,
    photoPageUrl: credit?.pageUrl ?? null,
  };
}

export interface ImageInfoResponse {
  query?: {
    normalized?: Array<{ from: string; to: string }>;
    pages?: Array<{
      title?: string;
      missing?: boolean;
      imageinfo?: Array<{ extmetadata?: ExtMetadata }>;
    }>;
  };
}

/** The `titles` value Commons expects for a filename. */
export function commonsFileTitle(filename: string): string {
  return `File:${filename.replace(/_/g, " ")}`;
}

/**
 * Credits of one imageinfo answer, keyed by the filename as asked. A file Commons does not know,
 * or one without a licence name, is left out.
 */
export function creditsFromImageInfo(
  data: ImageInfoResponse,
  filenames: string[]
): Map<string, PhotoCredit> {
  const found = new Map<string, PhotoCredit>();
  const byTitle = new Map(filenames.map((name) => [commonsFileTitle(name), name]));
  // Commons may rewrite a title (first letter upper-cased): follow it back to the input.
  const normalized = new Map(
    (data.query?.normalized ?? []).map((n) => [n.to, byTitle.get(n.from)] as const)
  );
  for (const page of data.query?.pages ?? []) {
    if (page.missing || !page.title) continue;
    const filename = byTitle.get(page.title) ?? normalized.get(page.title);
    if (!filename) continue;
    const credit = parseCommonsCredit(page.imageinfo?.[0]?.extmetadata, filename);
    if (credit) found.set(filename, credit);
  }
  return found;
}
