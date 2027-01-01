/**
 * Exposes the stable public identifier (poligraphId, see /docs/api#poligraphid)
 * in JSON API responses.
 *
 * Prisma names the column `publicId`; the public contract (CSV exports, /id/{poligraphId},
 * docs) calls it `poligraphId`. This helper renames it and places it right after `id`, so
 * every JSON object carries both keys in the same order. The field is additive: `id` (cuid)
 * and `slug` stay unchanged for existing clients.
 */
export type WithPoligraphId<T extends { id: string; publicId: string | null }> = {
  id: T["id"];
  poligraphId: string | null;
} & Omit<T, "id" | "publicId">;

export function withPoligraphId<T extends { id: string; publicId: string | null }>(
  entity: T
): WithPoligraphId<T> {
  const { id, publicId, ...rest } = entity;
  return { id, poligraphId: publicId, ...rest };
}
