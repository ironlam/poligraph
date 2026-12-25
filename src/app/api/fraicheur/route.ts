import { NextResponse } from "next/server";
import { withPublicRoute } from "@/lib/api/with-public-route";
import { withCache } from "@/lib/cache";
import { getDataFreshness } from "@/lib/data/data-freshness";

/** Regenerated at most once an hour: see `src/lib/data/data-freshness.ts`. */
export const revalidate = 3600;

/**
 * @openapi
 * /api/fraicheur:
 *   get:
 *     summary: Fraîcheur des jeux de données
 *     description: >
 *       Pour chaque jeu de données public (votes, affaires, élus, fact-checks) :
 *       cadence prévue, dernière synchronisation réussie, jour de la dernière
 *       modification des données publiées et date du dernier élément couvert.
 *       Les dates de modification sont des jours (heure de Paris), globales au jeu
 *       de données : aucune liste des fiches modifiées n'est publiée.
 *       Réponse recalculée au plus une fois par heure.
 *     tags: [Fraîcheur]
 *     responses:
 *       200:
 *         description: Fraîcheur par jeu de données
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 generatedAt:
 *                   type: string
 *                   format: date-time
 *                 datasets:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       id:
 *                         type: string
 *                         enum: [votes, affaires, elus, factchecks]
 *                       label:
 *                         type: string
 *                       cadence:
 *                         type: string
 *                       status:
 *                         type: string
 *                         enum: [on_schedule, late, not_tracked]
 *                         description: >
 *                           not_tracked quand le jeu n'a pas de passage automatique
 *                           enregistré comme réussi (validation humaine, tâche hebdomadaire).
 *                       lastSuccessfulSync:
 *                         type: string
 *                         format: date-time
 *                         nullable: true
 *                       lastContentChange:
 *                         type: string
 *                         format: date
 *                         nullable: true
 *                       latestItemDate:
 *                         type: string
 *                         format: date
 *                         nullable: true
 *                       endpoints:
 *                         type: array
 *                         items:
 *                           type: string
 */
export const GET = withPublicRoute(async () => {
  const report = await getDataFreshness();
  return withCache(NextResponse.json(report), "static");
});
