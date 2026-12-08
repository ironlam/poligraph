import { NextResponse } from "next/server";
import { withPublicRoute } from "@/lib/api/with-public-route";
import { withCache } from "@/lib/cache";
import { searchDeclarationSuggestions } from "@/lib/data/declarations";

/** Suggestions scoped to the declarations listing: people whose declarations can be read. */
export const GET = withPublicRoute(async (request) => {
  const params = request.nextUrl.searchParams;
  const query = (params.get("q") ?? "").trim().slice(0, 100);
  const party = (params.get("party") ?? "").slice(0, 100);
  return withCache(
    NextResponse.json({ people: await searchDeclarationSuggestions(query, party || undefined) }),
    "none"
  );
});
