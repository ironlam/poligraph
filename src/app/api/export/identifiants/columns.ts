import type { DataSource } from "@/generated/prisma";

/**
 * Column contract of the identifier concordance export.
 *
 * The file is published as an open dataset and joined by other people's scripts on its
 * headers: dropping, renaming or reordering a column is a breaking change, hence the test.
 */
export const IDENTIFIER_EXPORT_COLUMNS = [
  { key: "poligraphId" as const, header: "poligraph_id" },
  { key: "lastName" as const, header: "nom" },
  { key: "firstName" as const, header: "prenom" },
  { key: "profileUrl" as const, header: "url_poligraph" },
  { key: "assembleeNationale" as const, header: "id_assemblee_nationale" },
  { key: "senat" as const, header: "id_senat" },
  { key: "parlementEuropeen" as const, header: "id_parlement_europeen" },
  { key: "hatvp" as const, header: "id_hatvp" },
  { key: "wikidata" as const, header: "id_wikidata" },
];

type IdentifierKey = "assembleeNationale" | "senat" | "parlementEuropeen" | "hatvp" | "wikidata";

/**
 * The sources this export may carry, and nothing else. An allowlist, not a filter on what to
 * hide: a source added to `DataSource` later stays out until someone decides its identifiers
 * can go out under an open licence (OpenSanctions, for one, is not reusable commercially).
 */
export const IDENTIFIER_SOURCES = {
  ASSEMBLEE_NATIONALE: "assembleeNationale",
  SENAT: "senat",
  PARLEMENT_EUROPEEN: "parlementEuropeen",
  HATVP: "hatvp",
  WIKIDATA: "wikidata",
} as const satisfies Partial<Record<DataSource, IdentifierKey>>;

export const IDENTIFIER_SOURCE_LIST = Object.keys(IDENTIFIER_SOURCES) as DataSource[];

/** Separator between two identifiers of the same source for one person. */
export const IDENTIFIER_SEPARATOR = ";";

type PoliticianWithIds = {
  publicId: string | null;
  slug: string;
  firstName: string;
  lastName: string;
  externalIds: { source: DataSource; externalId: string }[];
};

export type IdentifierRow = Record<(typeof IDENTIFIER_EXPORT_COLUMNS)[number]["key"], string>;

function isIdentifierSource(source: DataSource): source is keyof typeof IDENTIFIER_SOURCES {
  return source in IDENTIFIER_SOURCES;
}

/**
 * One row per person. A person can hold several identifiers in one source: they are sorted and
 * joined, so the file does not change from one export to the next when nothing changed.
 */
export function toIdentifierRow(politician: PoliticianWithIds, siteUrl: string): IdentifierRow {
  const bySource: Record<IdentifierKey, string[]> = {
    assembleeNationale: [],
    senat: [],
    parlementEuropeen: [],
    hatvp: [],
    wikidata: [],
  };
  for (const { source, externalId } of politician.externalIds) {
    if (isIdentifierSource(source)) bySource[IDENTIFIER_SOURCES[source]].push(externalId);
  }
  const join = (ids: string[]) => [...new Set(ids)].sort().join(IDENTIFIER_SEPARATOR);

  return {
    poligraphId: politician.publicId ?? "",
    lastName: politician.lastName,
    firstName: politician.firstName,
    profileUrl: `${siteUrl}/politiques/${politician.slug}`,
    assembleeNationale: join(bySource.assembleeNationale),
    senat: join(bySource.senat),
    parlementEuropeen: join(bySource.parlementEuropeen),
    hatvp: join(bySource.hatvp),
    wikidata: join(bySource.wikidata),
  };
}

/** A row with no external identifier links nothing, and is left out of the table. */
export function hasIdentifier(row: IdentifierRow): boolean {
  return Boolean(
    row.assembleeNationale || row.senat || row.parlementEuropeen || row.hatvp || row.wikidata
  );
}
