import { db } from "@/lib/db";

/**
 * Durée de conservation du journal des recherches. Trois mois suffisent pour lire les besoins
 * (requêtes sans résultat, catégories cliquées) et bornent la table : à quelques milliers de
 * recherches par jour, elle reste sous le million de lignes courtes.
 */
export const SEARCH_LOG_RETENTION_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Supprime les entrées plus anciennes que la durée de conservation, via l'index sur createdAt. */
export async function purgeSearchQueryLog(now: Date = new Date()): Promise<{ deleted: number }> {
  const cutoff = new Date(now.getTime() - SEARCH_LOG_RETENTION_DAYS * DAY_MS);
  const { count } = await db.searchQueryLog.deleteMany({ where: { createdAt: { lt: cutoff } } });
  return { deleted: count };
}
