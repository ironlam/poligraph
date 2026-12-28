import { env } from "@/config/env/server";
import { db } from "@/lib/db";
import { DataSource, MandateType } from "@/generated/prisma";
import { HTTPClient } from "@/lib/api/http-client";
import { WIKIDATA_RATE_LIMIT_MS } from "@/config/rate-limits";
import { PHOTO_SOURCE_PRIORITY, shouldUpdatePhoto } from "@/config/photos";
import { COMMONS_STORED_WIDTH, commonsThumbnailUrl } from "@/lib/photos/commons";
import {
  commonsFilenameFromUrl,
  creditColumns,
  type PhotoCredit,
} from "@/lib/photos/commons-credit";
import { fetchCommonsCredits } from "@/lib/api/commons";
import { classifyPhotoBytes } from "@/lib/photos/source-photo";
import { requestProfileRefresh } from "@/lib/politicians/profile-snapshot/request";
import { uploadSourcePhotoCopy } from "@/lib/photos/blob";
import { createSyncLogger } from "@/lib/sync/logger";
import { withRunLease } from "@/services/sync/run-lease";

const log = createSyncLogger("photos");

const wikidataClient = new HTTPClient({ rateLimitMs: WIKIDATA_RATE_LIMIT_MS });

interface PhotoSyncResult {
  success: boolean;
  checked: number;
  updated: number;
  /** Same photo, same source, same bytes as the stored copy: nothing written but the stamp. */
  unchanged: number;
  validated: number;
  invalidUrls: number;
  errors: string[];
  /** The run hit its time budget before the end of the list: the next run resumes there. */
  stoppedOnBudget: boolean;
  /** Another photo sync held the lease: this one did nothing and the running one carries on. */
  skippedAlreadyRunning: boolean;
}

type PhotoFetch =
  | { kind: "photo"; buffer: Buffer; contentType: string }
  /** Downloaded fine, but the bytes are a placeholder or a web page. */
  | { kind: "not-a-photo" }
  /** Error status or network failure: says nothing about the photo itself. */
  | { kind: "unreachable" };

/**
 * Download a photo and check the bytes. A HEAD request used to be enough here,
 * which let NosSénateurs placeholders (a 200 with a black 129-byte PNG) count as
 * valid photos.
 */
async function fetchPhoto(url: string): Promise<PhotoFetch> {
  let buffer: Buffer;
  try {
    const { status, data } = await wikidataClient.getBuffer(url);
    // Only a 200 with a body says anything about the photo. The European
    // Parliament firewall answers a 202 with an empty body, which once had every
    // official MEP portrait replaced or removed.
    if (status !== 200 || data.length === 0) return { kind: "unreachable" };
    buffer = data;
  } catch {
    return { kind: "unreachable" };
  }
  // Only a real image too small to be a portrait proves the source has none. Any other body (an
  // HTML interstitial served with a 200) says nothing about the photo.
  const bytes = classifyPhotoBytes(buffer);
  if (bytes.kind === "photo") return { kind: "photo", buffer, contentType: bytes.contentType };
  return bytes.kind === "placeholder" ? { kind: "not-a-photo" } : { kind: "unreachable" };
}

/**
 * Copy the photo to Vercel Blob so pages do not depend on the source host: the
 * image optimizer answers 502 on some of them. A failed upload (no token on a
 * local run, Blob outage) leaves the copy empty, as before.
 */
async function copyToBlob(
  politicianId: string,
  photo: { buffer: Buffer; contentType: string }
): Promise<string | null> {
  try {
    return await uploadSourcePhotoCopy(politicianId, photo.buffer, photo.contentType);
  } catch (error) {
    // With a token, a failed upload is an outage or an expired token: abort rather than store
    // photos without their copy. Without one (a local run), keep the photo and skip the copy.
    if (env.BLOB_READ_WRITE_TOKEN) throw error;
    return null;
  }
}

/**
 * Whether the stored Blob copy holds exactly these bytes. Any doubt (no copy, unreadable copy)
 * answers false, so the photo is copied again rather than kept stale.
 */
async function sameAsStoredCopy(blobUrl: string | null, buffer: Buffer): Promise<boolean> {
  if (!blobUrl) return false;
  try {
    const response = await fetch(blobUrl);
    if (!response.ok) return false;
    return Buffer.from(await response.arrayBuffer()).equals(buffer);
  } catch {
    return false;
  }
}

/**
 * Get photo URL from Wikidata P18 via REST API + Wikimedia Commons thumbnail.
 *
 * Uses the Wikidata REST API (not SPARQL) for speed and reliability, then
 * constructs a direct thumbnail URL. The width must come from the official
 * allowed list, otherwise upload.wikimedia.org rejects the hotlink — see
 * `@/lib/photos/commons`.
 */
async function getWikidataPhoto(wikidataId: string): Promise<string | null> {
  try {
    const { data } = await wikidataClient.get<{
      claims?: { P18?: Array<{ mainsnak?: { datavalue?: { value: string } } }> };
    }>(
      `https://www.wikidata.org/w/api.php?action=wbgetclaims&entity=${wikidataId}&property=P18&format=json`
    );

    const filename = data.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
    if (!filename) return null;

    return commonsThumbnailUrl(filename, COMMONS_STORED_WIDTH);
  } catch {
    return null;
  }
}

/**
 * Normalize name for HATVP photo URL (remove accents, lowercase)
 */
function normalizeForHatvp(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // Remove accents
    .replace(/[^a-z]/g, ""); // Keep only letters
}

/**
 * Generate potential photo URLs based on politician data
 */
async function getPotentialPhotoUrls(politician: {
  id: string;
  slug: string;
  firstName: string;
  lastName: string;
  externalIds: { source: DataSource; externalId: string }[];
  mandates: { type: MandateType; isCurrent: boolean }[];
}): Promise<{ url: string; source: string }[]> {
  const urls: { url: string; source: string }[] = [];

  // Check mandate types to determine which sources to try
  const hasDeputeMandate = politician.mandates.some((m) => m.type === MandateType.DEPUTE);
  const hasSenateurMandate = politician.mandates.some((m) => m.type === MandateType.SENATEUR);
  const gouvernementTypes: MandateType[] = [
    MandateType.MINISTRE,
    MandateType.PREMIER_MINISTRE,
    MandateType.MINISTRE_DELEGUE,
    MandateType.SECRETAIRE_ETAT,
  ];
  const hasGouvernementMandate = politician.mandates.some((m) =>
    gouvernementTypes.includes(m.type)
  );

  // Get external IDs
  const anId = politician.externalIds.find(
    (e) => e.source === DataSource.ASSEMBLEE_NATIONALE
  )?.externalId;
  const senatId = politician.externalIds.find((e) => e.source === DataSource.SENAT)?.externalId;
  const wikidataId = politician.externalIds.find(
    (e) => e.source === DataSource.WIKIDATA
  )?.externalId;

  // 1. Assemblée Nationale (highest priority for deputies)
  if (anId && hasDeputeMandate) {
    urls.push({
      url: `https://www.assemblee-nationale.fr/dyn/static/tribun/17/photos/${anId.replace("PA", "")}.jpg`,
      source: "assemblee-nationale",
    });
  }

  // 2. Sénat (highest priority for senators)
  if (senatId && hasSenateurMandate) {
    urls.push({
      url: `https://www.senat.fr/senimg/${senatId}.jpg`,
      source: "senat",
    });
  }

  // 3. HATVP photos (format: nom-prenom.jpg)
  // Try for government members and anyone with HATVP declaration
  if (hasGouvernementMandate || politician.externalIds.some((e) => e.source === DataSource.HATVP)) {
    const hatvpName = `${normalizeForHatvp(politician.lastName)}-${normalizeForHatvp(politician.firstName)}`;
    urls.push({
      url: `https://www.hatvp.fr/livraison/photos_gouvernement/${hatvpName}.jpg`,
      source: "hatvp",
    });
  }

  // 4. Wikidata
  if (wikidataId) {
    const wikiPhoto = await getWikidataPhoto(wikidataId);
    if (wikiPhoto) {
      urls.push({ url: wikiPhoto, source: "wikidata" });
    }
  }

  return urls;
}

/**
 * Credit of a Commons photo, or null for any other photo. A failed read of the credit does not
 * hold back the photo: `sync:photo-credits` fills the gap on its next run.
 */
async function creditOf(url: string): Promise<PhotoCredit | null> {
  const filename = commonsFilenameFromUrl(url);
  if (!filename) return null;
  try {
    return (await fetchCommonsCredits([filename])).get(filename) ?? null;
  } catch (error) {
    log.warn(`Crédit Commons illisible pour ${filename}`, { error: String(error) });
    return null;
  }
}

/**
 * One photo sync at a time, whatever starts it: the weekly workflow, the manual "Sync Photos"
 * workflow or the Inngest function. Two runs read the same rows, upload two Blob copies of the
 * same photo and race on the update, leaving the losing copy orphaned (issue #984). GitHub
 * concurrency groups only cover one of those entry points, so the lease lives in the database.
 */
const PHOTO_SYNC_LEASE = "sync-photos";

type PhotoSyncOptions = Parameters<typeof runPhotoSync>[0];

/**
 * Sync photos for all politicians without photos or with invalid photos
 */
export async function syncPhotos(options: PhotoSyncOptions = {}): Promise<PhotoSyncResult> {
  const result = await withRunLease(PHOTO_SYNC_LEASE, () => runPhotoSync(options));
  if (result !== null) return result;

  log.info("Une synchro des photos est déjà en cours : cette exécution ne fait rien.");
  return {
    success: true,
    checked: 0,
    updated: 0,
    unchanged: 0,
    validated: 0,
    invalidUrls: 0,
    errors: [],
    stoppedOnBudget: false,
    skippedAlreadyRunning: true,
  };
}

async function runPhotoSync(
  options: {
    validateExisting?: boolean;
    limit?: number;
    slugs?: string[];
    /**
     * Stop cleanly once this much time has passed. Each politician is stamped as it is checked,
     * so a scheduled run that stops here resumes where it left off; a step timeout killed the
     * job instead and marked the whole sync failed.
     */
    maxDurationMs?: number;
  } = {}
): Promise<PhotoSyncResult> {
  const { validateExisting = false, limit, slugs, maxDurationMs } = options;
  let deadline: number | undefined;
  if (maxDurationMs !== undefined) deadline = Date.now() + maxDurationMs;

  const result: PhotoSyncResult = {
    success: false,
    checked: 0,
    updated: 0,
    unchanged: 0,
    validated: 0,
    invalidUrls: 0,
    errors: [],
    stoppedOnBudget: false,
    skippedAlreadyRunning: false,
  };
  const changed = new Set<string>();

  try {
    log.info("Starting photo sync...");

    // Get politicians who need photos
    const politicians = await db.politician.findMany({
      // Validation only reads politicians who have a photo: walking the 47 600
      // without one queried Wikidata for each and took over three hours. Finding
      // missing photos is the default mode's job. --slug targets named
      // politicians whatever their photo.
      where: slugs?.length
        ? { slug: { in: slugs } }
        : validateExisting
          ? { AND: [{ photoUrl: { not: null } }, { photoUrl: { not: "" } }] }
          : { OR: [{ photoUrl: null }, { photoUrl: "" }] },
      // Rotation cursor: process the least-recently-checked first so a bounded
      // (--limit) run eventually covers everyone across successive syncs.
      orderBy: { photoCheckedAt: { sort: "asc", nulls: "first" } },
      take: limit,
      select: {
        id: true,
        slug: true,
        firstName: true,
        lastName: true,
        fullName: true,
        photoUrl: true,
        photoSource: true,
        blobPhotoUrl: true,
        externalIds: {
          select: { source: true, externalId: true },
        },
        mandates: {
          select: { type: true, isCurrent: true },
        },
      },
    });

    log.info(`Checking ${politicians.length} politicians${limit ? ` (limit ${limit})` : ""}...`);

    for (const politician of politicians) {
      if (deadline !== undefined && Date.now() >= deadline) {
        result.stoppedOnBudget = true;
        log.info(
          `Budget de temps atteint après ${result.checked}/${politicians.length} élus : la suite au prochain passage.`
        );
        break;
      }
      result.checked++;

      // If validating existing photos, check if current URL is valid
      let currentIsNotAPhoto = false;
      if (validateExisting && politician.photoUrl) {
        const current = await fetchPhoto(politician.photoUrl);
        if (current.kind === "photo") {
          result.validated++;
          if (!politician.blobPhotoUrl) {
            const blobPhotoUrl = await copyToBlob(politician.id, current);
            if (blobPhotoUrl) {
              await db.politician.update({ where: { id: politician.id }, data: { blobPhotoUrl } });
              changed.add(politician.id);
            }
          }
          continue;
        }
        currentIsNotAPhoto = current.kind === "not-a-photo";
        result.invalidUrls++;
        log.info(`Invalid photo URL for ${politician.fullName}: ${politician.photoUrl}`);
      }

      // Try to get a new photo
      const potentialUrls = await getPotentialPhotoUrls(politician);

      // Sort by priority
      potentialUrls.sort((a, b) => {
        const priorityA = PHOTO_SOURCE_PRIORITY[a.source] ?? 0;
        const priorityB = PHOTO_SOURCE_PRIORITY[b.source] ?? 0;
        return priorityB - priorityA;
      });

      // Try each URL until one works
      let stamped = false;
      for (const { url, source } of potentialUrls) {
        const candidate = await fetchPhoto(url);
        if (candidate.kind === "photo") {
          // The same photo found again is no change: no new Blob copy (each upload gets a new
          // URL, which would change every profile and page showing the avatar), no recompute.
          // Left to the stamp below.
          if (
            !currentIsNotAPhoto &&
            url === politician.photoUrl &&
            source === politician.photoSource &&
            (await sameAsStoredCopy(politician.blobPhotoUrl, candidate.buffer))
          ) {
            result.unchanged++;
            break;
          }
          // Check if this is a better source than current
          // A real photo beats a placeholder whatever its source rank.
          if (currentIsNotAPhoto || shouldUpdatePhoto(politician.photoSource, source)) {
            await db.politician.update({
              where: { id: politician.id },
              data: {
                photoUrl: url,
                photoSource: source,
                blobPhotoUrl: await copyToBlob(politician.id, candidate),
                photoCheckedAt: new Date(),
                // The licence of a Commons portrait requires its credit (#1671); any other photo
                // clears the one left by a previous file.
                ...creditColumns(await creditOf(url)),
              },
            });
            stamped = true;
            changed.add(politician.id);
            result.updated++;
            log.info(`Updated photo for ${politician.fullName} (${source})`);
          }
          break;
        }
      }

      // Stamp the rotation cursor even when no photo was found, so the next
      // bounded run advances past this politician instead of retrying it.
      // Done per-row (not in one final batch) so progress survives a timeout.
      // A current photo that downloads fine but is not one (placeholder, web
      // page) is removed when nothing replaced it, so the profile shows initials
      // rather than a black box. An unreachable source is left alone: a timeout
      // says nothing about the photo.
      if (!stamped) {
        await db.politician.update({
          where: { id: politician.id },
          data: currentIsNotAPhoto
            ? {
                photoUrl: null,
                photoSource: null,
                blobPhotoUrl: null,
                photoCheckedAt: new Date(),
                ...creditColumns(null),
              }
            : { photoCheckedAt: new Date() },
        });
        if (currentIsNotAPhoto) changed.add(politician.id);
      }

      // Progress logging every 100 politicians
      if (result.checked % 100 === 0) {
        log.info(
          `Progress: ${result.checked}/${politicians.length} checked, ${result.updated} updated`
        );
      }
    }

    result.success = true;
    log.info("\nPhoto sync completed", { result });
  } catch (error) {
    result.errors.push(String(error));
    log.error("Photo sync failed", { error });
  }

  // Profile pages render a precomputed document that carries the photo fields. Refresh the rows
  // written, even when the run stopped early, or their avatar keeps the old URL.
  if (changed.size > 0) {
    await requestProfileRefresh({ politicianIds: [...changed] }, "sync:photos");
  }

  return result;
}

/**
 * Get photo stats
 */
export async function getPhotoStats() {
  const [total, withPhoto, withoutPhoto] = await Promise.all([
    db.politician.count(),
    db.politician.count({ where: { photoUrl: { not: null } } }),
    db.politician.count({ where: { OR: [{ photoUrl: null }, { photoUrl: "" }] } }),
  ]);

  // Group by source
  const bySources = await db.politician.groupBy({
    by: ["photoSource"],
    _count: { photoSource: true },
    where: { photoSource: { not: null } },
  });

  return {
    total,
    withPhoto,
    withoutPhoto,
    bySource: bySources.reduce(
      (acc, s) => {
        acc[s.photoSource || "unknown"] = s._count.photoSource;
        return acc;
      },
      {} as Record<string, number>
    ),
  };
}
