import { NextResponse } from "next/server";
import { withPublicRoute } from "@/lib/api/with-public-route";
import { withCache } from "@/lib/cache";
import { searchFactcheckSuggestions } from "@/lib/data/factchecks";

/** Suggestions scoped to the fact-checks listing and its filters. */
export const GET = withPublicRoute(async (request) => {
  const params = request.nextUrl.searchParams;
  const query = (params.get("q") ?? "").trim().slice(0, 100);
  const field = (key: string) => (params.get(key) ?? "").slice(0, 100) || undefined;
  return withCache(
    NextResponse.json(
      await searchFactcheckSuggestions(query, {
        source: field("source"),
        verdict: field("verdict"),
        politicianSlug: field("politician"),
        directOnly: params.get("directOnly") === "1",
      })
    ),
    "none"
  );
});
