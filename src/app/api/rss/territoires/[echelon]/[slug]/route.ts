import { NextResponse } from "next/server";
import { SITE_URL } from "@/config/site";
import { withPublicRoute } from "@/lib/api/with-public-route";
import { getFluxTerritoire } from "@/lib/data/territoire-fil";
import { buildRss, createRssResponse } from "@/lib/rss";
import { fluxItem, resolveFluxTerritoire } from "@/lib/territoires/flux";

export const GET = withPublicRoute(async (_request, context) => {
  const { echelon = "", slug = "" } = await context.params;
  const territoire = resolveFluxTerritoire(echelon, slug);
  if (!territoire) return NextResponse.json({ error: "Territoire introuvable" }, { status: 404 });

  const evenements = await getFluxTerritoire(territoire.type, territoire.code);
  const xml = buildRss(
    {
      title: `Poligraph : ${territoire.nom}`,
      link: `${SITE_URL}${territoire.page}`,
      feedUrl: `${SITE_URL}${territoire.flux}`,
      description: `${territoire.nom} : les dernières nouvelles du territoire publiées sur Poligraph, chacune avec sa date et le lien vers sa source.`,
    },
    evenements.map(fluxItem)
  );
  return createRssResponse(xml);
});
