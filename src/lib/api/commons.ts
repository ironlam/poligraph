import { HTTPClient } from "@/lib/api/http-client";
import { WIKIDATA_RATE_LIMIT_MS } from "@/config/rate-limits";
import {
  commonsFileTitle,
  creditsFromImageInfo,
  type ImageInfoResponse,
  type PhotoCredit,
} from "@/lib/photos/commons-credit";

/** The imageinfo API accepts at most 50 titles per request. */
const BATCH_SIZE = 50;

const client = new HTTPClient({ rateLimitMs: WIKIDATA_RATE_LIMIT_MS });

/**
 * Credits (author, licence, file page) of many Wikimedia Commons files, keyed by the filename
 * as passed. One request per 50 files.
 */
export async function fetchCommonsCredits(filenames: string[]): Promise<Map<string, PhotoCredit>> {
  const found = new Map<string, PhotoCredit>();
  const unique = [...new Set(filenames.filter(Boolean))];

  for (let i = 0; i < unique.length; i += BATCH_SIZE) {
    const batch = unique.slice(i, i + BATCH_SIZE);
    const params = new URLSearchParams({
      action: "query",
      prop: "imageinfo",
      iiprop: "extmetadata",
      iiextmetadatafilter: "Artist|Attribution|LicenseShortName|LicenseUrl",
      titles: batch.map(commonsFileTitle).join("|"),
      format: "json",
      formatversion: "2",
    });
    const { data } = await client.get<ImageInfoResponse>(
      `https://commons.wikimedia.org/w/api.php?${params}`
    );
    for (const [name, credit] of creditsFromImageInfo(data, batch)) found.set(name, credit);
  }

  return found;
}
