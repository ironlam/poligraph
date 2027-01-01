import { db } from "@/lib/db";
import { toCSV, createCSVResponse } from "@/lib/csv";
import { SITE_URL } from "@/config/site";
import { withPublicRoute } from "@/lib/api/with-public-route";
import { withCache } from "@/lib/cache";
import { PUBLIC_POLITICIAN_WHERE } from "@/lib/api/public-contract";
import { EXPORT_CACHE_TAGS, EXPORT_ROLLUP_TAG } from "@/lib/api/export-cache-tags";
import { readInPages } from "@/lib/api/paged-read";
import {
  IDENTIFIER_EXPORT_COLUMNS,
  IDENTIFIER_SOURCE_LIST,
  hasIdentifier,
  toIdentifierRow,
} from "./columns";

export const dynamic = "force-dynamic";

/** Upper bound for this export. Reaching it means the CSV is silently truncated. */
const EXPORT_CAP = 50000;

/**
 * @openapi
 * /api/export/identifiants:
 *   get:
 *     summary: Export CSV de la table de correspondance des identifiants
 *     description: >
 *       Une ligne par responsable politique publié qui porte au moins un identifiant externe.
 *       Colonnes : poligraph_id, nom, prenom, url_poligraph, puis l'identifiant de la personne
 *       à l'Assemblée nationale, au Sénat, au Parlement européen, à la HATVP et sur Wikidata.
 *       Une cellule vide signifie que Poligraph n'a pas établi le lien. Plusieurs identifiants
 *       d'une même source sont séparés par un point-virgule. Ce fichier est aussi publié sur
 *       data.gouv.fr sous licence ODbL 1.0.
 *     tags: [Exports]
 *     responses:
 *       200:
 *         description: Fichier CSV UTF-8 avec BOM
 *         content:
 *           text/csv:
 *             schema:
 *               type: string
 *       429:
 *         description: Plus de 5 requêtes par minute depuis la même adresse IP (20 pour l'adresse du fichier publié sur data.gouv.fr). L'en-tête Retry-After indique le délai en secondes.
 */
export const GET = withPublicRoute(async () => {
  // Paged: the nested `externalIds` read binds one parameter per politician of the page.
  const politicians = await readInPages(
    ({ skip, take }) =>
      db.politician.findMany({
        skip,
        take,
        where: {
          ...PUBLIC_POLITICIAN_WHERE,
          externalIds: { some: { source: { in: IDENTIFIER_SOURCE_LIST } } },
        },
        select: {
          publicId: true,
          slug: true,
          firstName: true,
          lastName: true,
          externalIds: {
            where: { source: { in: IDENTIFIER_SOURCE_LIST } },
            select: { source: true, externalId: true },
          },
        },
        // `id` last: pages need a total order.
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
      }),
    EXPORT_CAP
  );

  if (politicians.length === EXPORT_CAP) {
    console.warn(`[export] plafond de ${EXPORT_CAP} identifiants atteint, l'export est tronqué`);
  }

  const rows = politicians.map((p) => toIdentifierRow(p, SITE_URL)).filter(hasIdentifier);
  const csv = toCSV(rows, IDENTIFIER_EXPORT_COLUMNS, { neutralizeFormulas: true });
  const filename = `identifiants-${new Date().toISOString().split("T")[0]}.csv`;

  return withCache(createCSVResponse(csv, filename), "export", [
    EXPORT_CACHE_TAGS.politicians,
    EXPORT_ROLLUP_TAG,
  ]);
});
