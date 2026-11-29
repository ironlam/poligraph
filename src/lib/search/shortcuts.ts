import { Prisma } from "@/generated/prisma";
import { db } from "@/lib/db";
import { getPublicPartySqlWhere } from "@/lib/api/public-contract";
import { PUBLIC_TRACKED_PRESIDENTIAL_CANDIDACY_WHERE } from "@/lib/data/presidential-candidacy-policy";
import { getElectionIdBySlug } from "@/lib/elections/election-id";
import { PRESIDENTIELLE_2027_SLUG } from "@/lib/presidentielle/themes";
import { detectSearchIntent, type SearchIntent, type SearchShortcut } from "./intents";
import { normalizePartyQuery, partySlugsForAlias } from "./party-query";
import { searchPoliticianIdsByName } from "./politician-name";

const CANDIDATES_PATH = "/elections/presidentielle-2027/candidats";

/**
 * Raccourcis à afficher au-dessus des résultats. Aucune requête en base sans intention
 * reconnue : le coût d'une recherche ordinaire ne change pas.
 */
export async function resolveSearchShortcuts(
  raw: string,
  intent: SearchIntent | null = detectSearchIntent(raw)
): Promise<SearchShortcut[]> {
  if (intent === null) return [];
  if (intent.kind === "candidates") {
    return [{ label: "Candidats à la présidentielle 2027", href: CANDIDATES_PATH }];
  }
  if (intent.kind === "programme") return programmeShortcut(intent.name);
  return convictionsShortcut(intent.party);
}

/** La fiche candidat de la personne nommée, si elle a une candidature 2027 publique. */
async function programmeShortcut(name: string): Promise<SearchShortcut[]> {
  const [{ ids }, electionId] = await Promise.all([
    searchPoliticianIdsByName(name, { limit: 3 }),
    getElectionIdBySlug(PRESIDENTIELLE_2027_SLUG),
  ]);
  if (ids.length === 0 || electionId === null) return [];

  const candidacies = await db.candidacy.findMany({
    where: {
      ...PUBLIC_TRACKED_PRESIDENTIAL_CANDIDACY_WHERE,
      electionId,
      politicianId: { in: ids },
    },
    select: { politician: { select: { id: true, slug: true, fullName: true } } },
  });
  const byId = new Map(
    candidacies.flatMap((c) => {
      if (!c.politician) return [];
      return [[c.politician.id, c.politician] as const];
    })
  );
  const first = ids.map((id) => byId.get(id)).find((p) => p !== undefined);
  if (!first) return [];
  return [
    {
      label: `Programme de ${first.fullName} (présidentielle 2027)`,
      href: `${CANDIDATES_PATH}/${first.slug}`,
    },
  ];
}

/** Le listing des personnalités du parti, filtré sur les condamnations définitives. */
async function convictionsShortcut(partyText: string): Promise<SearchShortcut[]> {
  const normalized = normalizePartyQuery(partyText);
  const aliasSlugs = partySlugsForAlias(partyText);
  let slugClause = Prisma.empty;
  if (aliasSlugs.length > 0) slugClause = Prisma.sql`OR p."slug" IN (${Prisma.join(aliasSlugs)})`;

  const parties = await db.$queryRaw<{ id: string; shortName: string }[]>(Prisma.sql`
    SELECT p."id", p."shortName"
    FROM "Party" p
    WHERE ${getPublicPartySqlWhere()}
      AND (lower(unaccent(p."shortName")) = ${normalized}
        OR btrim(regexp_replace(lower(unaccent(p."name")), '[^a-z0-9]+', ' ', 'g')) = ${normalized}
        ${slugClause})
    ORDER BY p."dissolvedDate" IS NOT NULL, p."name"
    LIMIT 1
  `);
  const party = parties[0];
  if (!party) return [];
  const params = new URLSearchParams({ party: party.id, conviction: "true", financing: "true" });
  return [
    {
      label: `Personnalités ${party.shortName} condamnées définitivement`,
      href: `/politiques?${params.toString()}`,
    },
  ];
}
