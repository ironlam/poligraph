import { PoliticalPosition } from "@/generated/prisma";

/**
 * Wikidata items used as "political position" (P1387) by French parties, checked on
 * query.wikidata.org on 21/12/2026. Items absent from this table ("gauche radicale", "modéré"…)
 * are ignored: no position is ever derived from a label the table does not name.
 */
export const WIKIDATA_POSITION_MAP: Readonly<Record<string, PoliticalPosition>> = {
  Q1129409: PoliticalPosition.FAR_LEFT, // extrême gauche
  Q164597: PoliticalPosition.LEFT, // gauche
  Q737014: PoliticalPosition.CENTER_LEFT, // centre gauche
  Q6587194: PoliticalPosition.CENTER, // centrisme
  Q844072: PoliticalPosition.CENTER_RIGHT, // centre droit
  Q76074: PoliticalPosition.RIGHT, // droite
  Q204481: PoliticalPosition.FAR_RIGHT, // extrême droite
  Q127869500: PoliticalPosition.FAR_RIGHT, // extrême droite (second item)
  Q21848959: PoliticalPosition.FAR_RIGHT, // extrême droite politique
};

export interface CurrentPartyPosition {
  politicalPosition: PoliticalPosition | null;
  politicalPositionSource: string | null;
  politicalPositionOverride: boolean;
}

export type PositionUpdate = {
  politicalPosition: PoliticalPosition | null;
  politicalPositionSource: "wikidata" | null;
  politicalPositionSourceUrl: string | null;
} | null;

/**
 * What the party sync writes for the position, or null to leave it as it is.
 *
 * The rule: a position shown with "source Wikidata" is always one Wikidata states. One stated
 * position is taken. Several: the current one is kept if it is among them, otherwise none is
 * shown, because choosing between them would be an editorial call. None stated: a position
 * that claims Wikidata as its source is removed. A manual override is never touched.
 */
export function resolvePartyPosition(
  wikidataPositionIds: string[],
  wikidataId: string,
  current: CurrentPartyPosition | null
): PositionUpdate {
  if (current?.politicalPositionOverride) return null;

  const stated = [
    ...new Set(
      wikidataPositionIds
        .map((id) => WIKIDATA_POSITION_MAP[id])
        .filter((p): p is PoliticalPosition => p !== undefined)
    ),
  ];
  const sourceUrl = `https://www.wikidata.org/wiki/${wikidataId}`;
  const fromWikidata = (position: PoliticalPosition) => ({
    politicalPosition: position,
    politicalPositionSource: "wikidata" as const,
    politicalPositionSourceUrl: sourceUrl,
  });
  const none = {
    politicalPosition: null,
    politicalPositionSource: null,
    politicalPositionSourceUrl: null,
  };

  if (stated.length === 1) return fromWikidata(stated[0]!);

  const currentPosition = current?.politicalPosition ?? null;
  if (stated.length > 1) {
    return currentPosition && stated.includes(currentPosition)
      ? fromWikidata(currentPosition)
      : none;
  }

  if (current?.politicalPositionSource === "wikidata" && currentPosition) return none;
  return null;
}
