import { NextRequest, NextResponse } from "next/server";
import { withCache } from "@/lib/cache";
import { getElectionMapData } from "@/services/election-map";
import { withPublicRoute } from "@/lib/api/with-public-route";

export const GET = withPublicRoute(async (request: NextRequest) => {
  const { searchParams } = new URL(request.url);
  const electionSlug = searchParams.get("election") || "legislatives-2024";

  const { departments } = await getElectionMapData(electionSlug);
  return withCache(NextResponse.json({ departments, election: electionSlug }), "daily");
});
