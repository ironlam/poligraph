import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma";
import {
  getPoliticalFinancingBadgeSql,
  getProbityConvictionBadgeSql,
} from "@/lib/affairs/public-filters";
import type { PopularPolitician } from "./popular-index-types";

/**
 * Taille de l'index envoyé au navigateur. En prod (novembre 2026), 1 733 fiches publiées ont un
 * score de notoriété au-dessus du plancher commun (275) ; 2 000 les couvre toutes pour environ
 * 100 Ko gzip. Au-delà, chaque entrée ajoutée pèse sur tous les visiteurs qui ouvrent la palette
 * pour des noms que presque personne ne cherche : la longue traîne reste au serveur.
 */
export const POPULAR_INDEX_SIZE = 2000;

interface RawPopularPolitician {
  slug: string;
  fullName: string;
  photoUrl: string | null;
  partyShortName: string | null;
  partyColor: string | null;
  mandateType: string | null;
  hasProbityConviction: boolean;
  hasPoliticalFinancingConviction: boolean;
  prominenceScore: number;
}

/**
 * Les personnes publiées les plus connues, dans la forme que la palette affiche déjà
 * (`GlobalSearchResponse.politicians`) plus le score de notoriété pour le classement local.
 *
 * Coût : une lecture par jour (profil `synced`) ou par purge du tag `politicians` / `affairs`,
 * pas une par visiteur. Les mêmes colonnes et filtres que /api/search/global, pour que les
 * résultats locaux et serveur ne se contredisent pas.
 */
export async function getPopularPoliticianIndex(): Promise<PopularPolitician[]> {
  "use cache";
  cacheTag("politicians", "affairs");
  cacheLife("synced");

  const rows = await db.$queryRaw<RawPopularPolitician[]>(Prisma.sql`
    SELECT p."slug", p."fullName", p."photoUrl", p."prominenceScore",
           party."shortName" AS "partyShortName",
           party."color" AS "partyColor",
           (SELECT m."type" FROM "Mandate" m
            WHERE m."politicianId" = p."id" AND m."isCurrent" = true
            LIMIT 1) AS "mandateType",
           EXISTS (SELECT 1 FROM "Affair" a
                   WHERE a."politicianId" = p."id" AND ${getProbityConvictionBadgeSql()})
             AS "hasProbityConviction",
           EXISTS (SELECT 1 FROM "Affair" a
                   WHERE a."politicianId" = p."id" AND ${getPoliticalFinancingBadgeSql()})
             AS "hasPoliticalFinancingConviction"
    FROM "Politician" p
    LEFT JOIN "Party" party ON party."id" = p."currentPartyId"
    WHERE p."publicationStatus" = 'PUBLISHED'
    ORDER BY p."prominenceScore" DESC, p."id" ASC
    LIMIT ${POPULAR_INDEX_SIZE}
  `);

  return rows.map((r) => ({
    slug: r.slug,
    fullName: r.fullName,
    photoUrl: r.photoUrl,
    party: r.partyShortName,
    partyColor: r.partyColor,
    mandate: r.mandateType,
    hasProbityConviction: r.hasProbityConviction,
    hasPoliticalFinancingConviction: r.hasPoliticalFinancingConviction,
    score: r.prominenceScore,
  }));
}
