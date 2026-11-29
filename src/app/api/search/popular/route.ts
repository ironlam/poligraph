import { NextResponse } from "next/server";
import { withPublicRoute } from "@/lib/api/with-public-route";
import { withCache } from "@/lib/cache";
import { getPopularPoliticianIndex } from "@/lib/search/popular-index";
import type { PopularIndexResponse } from "@/lib/search/popular-index-types";

/**
 * Index des personnes les plus connues, chargé par la palette à son ouverture pour afficher les
 * noms dès la frappe, sans aller-retour serveur.
 *
 * Une seule URL, sans paramètre : une entrée de cache CDN partagée par tous les visiteurs, pas
 * une par requête tapée. Palier « daily » (5 min au CDN) parce que l'index porte la publication
 * et les mentions de condamnation ; la lecture en base, elle, est mise en cache par
 * `getPopularPoliticianIndex` et purgée par tag.
 */
export const GET = withPublicRoute(async () => {
  const politicians = await getPopularPoliticianIndex();
  const body: PopularIndexResponse = { politicians };
  return withCache(NextResponse.json(body), "daily");
});
