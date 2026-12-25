import { CHANGELOG_TYPE_LABELS } from "@/config/labels";
import { SITE_URL } from "@/config/site";
import { buildChangelogRss, CHANGELOG_FEEDS } from "@/lib/changelog/format";
import { getPublishedChangelog } from "@/lib/data/changelog";

/** The API announcements only, for developers who do not want the whole journal. */
export async function GET() {
  const entries = (await getPublishedChangelog()).filter((entry) => entry.type === "API");
  return new Response(
    buildChangelogRss(entries, CHANGELOG_TYPE_LABELS, SITE_URL, CHANGELOG_FEEDS.api),
    {
      headers: {
        "Content-Type": "application/rss+xml; charset=utf-8",
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
      },
    }
  );
}
