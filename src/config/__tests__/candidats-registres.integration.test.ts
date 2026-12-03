import { afterAll, describe, expect, it } from "vitest";
import { CANDIDATS_BLUESKY } from "@/config/candidats-bluesky";
import { CANDIDATS_SITES } from "@/config/candidats-sites";

/**
 * Every key of the candidate registers names a published fiche of a candidate to the 2027
 * presidential election. The candidates live only in the database, so this reads it: read-only,
 * and only when asked, never in the default run or in CI.
 *
 *   CONTROLE_REGISTRES_CANDIDATS=1 node --env-file=.env node_modules/.bin/vitest run candidats-registres
 */
const actif = process.env.CONTROLE_REGISTRES_CANDIDATS === "1" && !!process.env.DATABASE_URL;

(actif ? describe : describe.skip)("registres des candidats et fiches en base", () => {
  // Deferred: importing @/lib/db opens a pool.
  let db: typeof import("@/lib/db").db | undefined;

  afterAll(async () => {
    await db?.$disconnect();
  });

  it.each([
    ["Bluesky", CANDIDATS_BLUESKY],
    ["des sites", CANDIDATS_SITES],
  ])(
    "chaque clé du registre %s est la fiche publiée d'un candidat de 2027",
    async (_, registre) => {
      db ??= (await import("@/lib/db")).db;
      const cles = Object.keys(registre);
      const trouvees = await db.candidacy.findMany({
        where: {
          election: { slug: "presidentielle-2027" },
          politician: { slug: { in: cles }, publicationStatus: "PUBLISHED" },
        },
        select: { politician: { select: { slug: true } } },
      });
      const slugs = new Set(trouvees.map((c) => c.politician?.slug));
      expect(cles.filter((cle) => !slugs.has(cle))).toEqual([]);
    }
  );
});
