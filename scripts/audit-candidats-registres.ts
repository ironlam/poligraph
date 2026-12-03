/**
 * Read-only audit: every key of the candidate registers (`candidats-bluesky.ts`,
 * `candidats-sites.ts`) names the published fiche of a candidate to the 2027 presidential
 * election. A key that matches nothing shows no block and fails silently, so this says which.
 *
 * Reads the database of `.env`, writes nothing. Not a test: integration tests never point at
 * production (#547).
 *
 *   npm run audit:candidats-registres
 */

import { CANDIDATS_BLUESKY } from "@/config/candidats-bluesky";
import { CANDIDATS_SITES } from "@/config/candidats-sites";

/** Keys of the register with no published fiche among `slugs`, in the register's order. */
export function clesSansFiche(registre: Readonly<Record<string, unknown>>, slugs: Set<string>) {
  return Object.keys(registre).filter((cle) => !slugs.has(cle));
}

async function main() {
  const { db } = await import("@/lib/db");
  try {
    const candidatures = await db.candidacy.findMany({
      where: {
        election: { slug: "presidentielle-2027" },
        politician: { publicationStatus: "PUBLISHED" },
      },
      select: { politician: { select: { slug: true } } },
    });
    const slugs = new Set(candidatures.flatMap((c) => (c.politician ? [c.politician.slug] : [])));
    let erreurs = 0;
    for (const [nom, registre] of [
      ["Bluesky", CANDIDATS_BLUESKY],
      ["sites", CANDIDATS_SITES],
    ] as const) {
      const manquantes = clesSansFiche(registre, slugs);
      erreurs += manquantes.length;
      console.log(
        `Registre ${nom} : ${Object.keys(registre).length} clés, ` +
          (manquantes.length ? `sans fiche : ${manquantes.join(", ")}` : "toutes reliées")
      );
    }
    process.exitCode = erreurs ? 1 : 0;
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1]?.endsWith("audit-candidats-registres.ts")) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
