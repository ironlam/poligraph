import { NextResponse } from "next/server";
import { buildPaginationMeta, parseStrictPagination } from "@/lib/api/pagination";
import { withPublicRoute } from "@/lib/api/with-public-route";
import { withCache } from "@/lib/cache";
import {
  getPublicElectionIdentity,
  hasPublicTrackedPresidentialCandidacy,
} from "@/lib/data/presidential-candidacy-field";
import { listPublicPresidentialMeasures } from "@/lib/data/measures";
import { isReadablePresidentialMeasureTheme } from "@/lib/presidentielle/themes";
import { themeFromSlug } from "@/lib/theme-utils";

function parseOptionalBoolean(value: string | null): boolean | null | undefined {
  if (value === null) return undefined;
  if (value === "true") return true;
  if (value === "false") return false;
  return null;
}

const MAX_CANDIDATE_SLUG_LENGTH = 200;

/**
 * @openapi
 * /api/elections/{slug}/measures:
 *   get:
 *     summary: Mesures de programme d'une élection présidentielle
 *     description: |
 *       Retourne, page par page, les mesures de programme publiées pour une élection présidentielle. Seules les mesures relues et publiées, rattachées à une candidature suivie et publiée, sont exposées. L'ordre est celui de la création, sans classement des candidats.
 *
 *       Ces mesures sont des données traitées par Poligraph et relèvent du droit du producteur de base de données. Réutilisation pédagogique, journalistique et de recherche autorisée avec citation et lien ; extraction substantielle et usage commercial soumis à accord préalable. Voir https://poligraph.fr/docs/api#licence.
 *     tags: [Élections]
 *     parameters:
 *       - in: path
 *         name: slug
 *         required: true
 *         schema:
 *           type: string
 *         description: Slug de l'élection (ex. "presidentielle-2027")
 *       - in: query
 *         name: candidateSlug
 *         schema:
 *           type: string
 *           maxLength: 200
 *         description: Slug de la fiche politique d'un candidat suivi
 *       - in: query
 *         name: theme
 *         schema:
 *           type: string
 *         description: Slug d'un thème (ex. "sante")
 *       - in: query
 *         name: includeWithdrawn
 *         schema:
 *           type: boolean
 *           default: false
 *         description: Inclure les candidatures retirées. Seules les valeurs "true" et "false" sont acceptées.
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           minimum: 1
 *           default: 1
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 100
 *           default: 20
 *     responses:
 *       200:
 *         description: Page de mesures publiées
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 election:
 *                   type: object
 *                   properties:
 *                     id:
 *                       type: string
 *                       format: cuid
 *                     slug:
 *                       type: string
 *                     title:
 *                       type: string
 *                     type:
 *                       type: string
 *                       example: "PRESIDENTIELLE"
 *                 data:
 *                   type: array
 *                   items:
 *                     $ref: '#/components/schemas/PresidentialMeasure'
 *                 pagination:
 *                   $ref: '#/components/schemas/Pagination'
 *                 meta:
 *                   type: object
 *                   properties:
 *                     includeWithdrawn:
 *                       type: boolean
 *                     precisionField:
 *                       type: object
 *                       description: Avertissement sur le champ déprécié precision
 *                       properties:
 *                         deprecated:
 *                           type: boolean
 *                         meaning:
 *                           type: string
 *                         caveat:
 *                           type: string
 *       400:
 *         description: Paramètre invalide, ou élection qui n'est pas une présidentielle
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       404:
 *         description: Élection ou candidature non trouvée
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 *       500:
 *         description: Erreur serveur
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/Error'
 */
export const GET = withPublicRoute(async (request, context) => {
  const { slug } = await context.params;
  if (!slug) {
    return NextResponse.json({ error: "Slug d'élection invalide" }, { status: 400 });
  }
  const searchParams = request.nextUrl.searchParams;
  const candidateSlugParam = searchParams.get("candidateSlug");
  const themeParam = searchParams.get("theme");
  const includeWithdrawn = parseOptionalBoolean(searchParams.get("includeWithdrawn"));

  if (
    candidateSlugParam !== null &&
    (candidateSlugParam.trim() === "" ||
      candidateSlugParam !== candidateSlugParam.trim() ||
      candidateSlugParam.length > MAX_CANDIDATE_SLUG_LENGTH)
  ) {
    return NextResponse.json({ error: "Candidature invalide" }, { status: 400 });
  }
  const theme = themeParam === null ? undefined : themeFromSlug(themeParam);
  if (themeParam !== null && theme === null) {
    return NextResponse.json({ error: "Thème invalide" }, { status: 400 });
  }
  if (includeWithdrawn === null) {
    return NextResponse.json({ error: "Filtre includeWithdrawn invalide" }, { status: 400 });
  }
  const pagination = parseStrictPagination(searchParams, { defaultLimit: 20, maxLimit: 100 });
  if (pagination === null) {
    return NextResponse.json({ error: "Pagination invalide" }, { status: 400 });
  }

  const election = await getPublicElectionIdentity(slug);
  if (election === null) {
    return NextResponse.json({ error: "Élection non trouvée" }, { status: 404 });
  }
  if (election.type !== "PRESIDENTIELLE") {
    return NextResponse.json(
      { error: "Ce contrat est réservé aux élections présidentielles" },
      { status: 400 }
    );
  }
  if (theme != null && !isReadablePresidentialMeasureTheme(election.slug, theme)) {
    return NextResponse.json({ error: "Thème invalide" }, { status: 400 });
  }

  const candidateSlug = candidateSlugParam ?? undefined;
  if (
    candidateSlug !== undefined &&
    !(await hasPublicTrackedPresidentialCandidacy(election.id, candidateSlug))
  ) {
    return NextResponse.json({ error: "Candidature non trouvée" }, { status: 404 });
  }

  const { page, limit } = pagination;
  const result = await listPublicPresidentialMeasures({
    electionId: election.id,
    electionSlug: election.slug,
    candidateSlug,
    theme: theme ?? undefined,
    includeWithdrawn: includeWithdrawn ?? false,
    page,
    limit,
  });

  return withCache(
    NextResponse.json({
      election,
      data: result.data,
      pagination: buildPaginationMeta(page, limit, result.total),
      meta: {
        includeWithdrawn: includeWithdrawn ?? false,
        precisionField: {
          deprecated: true,
          meaning:
            "Indique uniquement si la formulation comporte une quantité explicite, en chiffres ou en toutes lettres.",
          caveat:
            "Ce champ ne décrit pas la nature de l'engagement et n'évalue ni son coût, ni son efficacité, ni sa faisabilité.",
        },
      },
    }),
    "daily"
  );
});
