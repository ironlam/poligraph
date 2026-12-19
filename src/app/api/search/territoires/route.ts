import { NextResponse } from "next/server";
import { withPublicRoute } from "@/lib/api/with-public-route";
import { withCache } from "@/lib/cache";
import { suggestTerritoires } from "@/lib/data/territoires-search";
import {
  territoireCommunePath,
  territoireDepartementPath,
  territoireRegionPath,
} from "@/lib/territoires/paths";

/**
 * @openapi
 * /api/search/territoires:
 *   get:
 *     summary: Suggestions de communes, départements et régions
 *     description: Territoires dont le nom contient le texte saisi (6 communes, 3 départements et 3 régions au plus). Un texte de cinq chiffres est lu comme un code postal ou un code INSEE. Les communes sont classées par pertinence, puis par population.
 *     tags: [Recherche]
 *     parameters:
 *       - in: query
 *         name: q
 *         required: true
 *         schema:
 *           type: string
 *           minLength: 2
 *           maxLength: 80
 *         description: Nom ou partie du nom d'un territoire, code postal, code INSEE ou code de département
 *         example: "saint-malo"
 *     responses:
 *       200:
 *         description: Communes, départements et régions correspondants, chacun avec l'adresse de sa page
 */
export const GET = withPublicRoute(async (request) => {
  // The reader bounds the text: a short one gives no row and no query.
  const { communes, departements, regions } = await suggestTerritoires(
    request.nextUrl.searchParams.get("q") ?? ""
  );
  // Free text: the response cannot be invalidated by tag, so it is not cached.
  return withCache(
    NextResponse.json({
      communes: communes.map((c) => ({
        code: c.inseeCode,
        name: c.name,
        postalCodes: c.postalCodes,
        departmentCode: c.department.code,
        departmentName: c.department.name,
        href: territoireCommunePath(c.inseeCode, c.name),
      })),
      departements: departements.map((d) => ({
        code: d.code,
        name: d.name,
        regionName: d.regionName,
        href: territoireDepartementPath(d.slug),
      })),
      regions: regions.map((r) => ({
        code: r.code,
        name: r.name,
        href: territoireRegionPath(r.slug),
      })),
    }),
    "none"
  );
});
