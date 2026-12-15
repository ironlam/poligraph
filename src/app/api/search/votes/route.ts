import { NextResponse } from "next/server";
import { withPublicRoute } from "@/lib/api/with-public-route";
import { withCache } from "@/lib/cache";
import { parseIntFilter } from "@/lib/data/query-params";
import { searchScrutinSuggestions } from "@/lib/data/scrutins";

/** Suggestions scoped to the votes listing and its filters. */
export const GET = withPublicRoute(async (request) => {
  const params = request.nextUrl.searchParams;
  const query = (params.get("q") ?? "").trim().slice(0, 100);
  const field = (key: string) => (params.get(key) ?? "").slice(0, 100) || undefined;
  return withCache(
    NextResponse.json(
      await searchScrutinSuggestions(query, {
        chamber: field("chamber"),
        result: field("result"),
        theme: field("theme"),
        legislature: parseIntFilter(params.get("legislature") ?? undefined),
        type: field("type"),
        explainedOnly: params.get("filter") === "expliques",
      })
    ),
    // Free text: never cached, like the listing's own search.
    "none"
  );
});
