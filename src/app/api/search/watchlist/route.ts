import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withPublicRoute } from "@/lib/api/with-public-route";
import { withCache } from "@/lib/cache";
import { PUBLIC_PARTY_WHERE, PUBLIC_POLITICIAN_WHERE } from "@/lib/api/public-contract";
import { orderByIds, searchPoliticianIdsByName } from "@/lib/search/politician-name";

/** Same name matching as the global search, keeping its relevance order. */
async function findWatchlistPoliticians(q: string) {
  const { ids } = await searchPoliticianIdsByName(q, { limit: 5 });
  if (ids.length === 0) return [];
  const rows = await db.politician.findMany({
    where: { ...PUBLIC_POLITICIAN_WHERE, id: { in: ids } },
    select: {
      id: true,
      slug: true,
      fullName: true,
      photoUrl: true,
      blobPhotoUrl: true,
      currentParty: { select: { shortName: true } },
      mandates: {
        where: { isCurrent: true },
        select: { type: true },
        take: 1,
      },
    },
  });
  return orderByIds(rows, ids);
}

export const GET = withPublicRoute(async (request: NextRequest) => {
  const q = request.nextUrl.searchParams.get("q")?.trim();

  if (!q || q.length < 2 || q.length > 100) {
    return NextResponse.json({ politicians: [], parties: [] });
  }

  const [politicians, parties] = await Promise.all([
    findWatchlistPoliticians(q),
    db.party.findMany({
      where: {
        ...PUBLIC_PARTY_WHERE,
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { shortName: { contains: q, mode: "insensitive" } },
        ],
      },
      select: {
        slug: true,
        name: true,
        shortName: true,
        color: true,
        _count: {
          select: {
            partyMemberships: {
              where: { endDate: null, politician: PUBLIC_POLITICIAN_WHERE },
            },
          },
        },
      },
      orderBy: { name: "asc" },
      take: 3,
    }),
  ]);

  const response = NextResponse.json({
    politicians: politicians.map((p) => ({
      slug: p.slug,
      fullName: p.fullName,
      photoUrl: p.photoUrl,
      blobPhotoUrl: p.blobPhotoUrl,
      party: p.currentParty?.shortName || null,
      mandate: p.mandates[0]?.type || null,
    })),
    parties: parties.map((p) => ({
      slug: p.slug,
      name: p.name,
      shortName: p.shortName,
      color: p.color,
      memberCount: p._count.partyMemberships,
    })),
  });

  return withCache(response, "daily");
});
