import { NextResponse } from "next/server";
import { withPublicRoute } from "@/lib/api/with-public-route";
import { withCache } from "@/lib/cache";
import { searchAffairSuggestions } from "@/lib/data/affairs";

/** Suggestions scoped to the affairs listing, never the global search's other families. */
export const GET = withPublicRoute(async (request) => {
  const params = request.nextUrl.searchParams;
  const query = (params.get("q") ?? "").trim().slice(0, 100);
  const filters = Object.fromEntries(
    ["mode", "certainty", "supercat", "category", "parti", "status", "personne"].map((key) => [
      key,
      (params.get(key) ?? "").slice(0, 100),
    ])
  );
  return withCache(NextResponse.json(await searchAffairSuggestions(query, filters)), "none");
});
