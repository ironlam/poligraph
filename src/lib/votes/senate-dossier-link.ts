/**
 * The dossier of a Sénat scrutin, read from the scrutin's own page on senat.fr.
 *
 * Each page carries, under « Sur le texte », one link to the Sénat's dossier législatif
 * (`/dossier-legislatif/pjlf2027.html`). The dossiers imported from the Assemblée keep that same
 * address in `senatUrl`. Matching the two file names is an official link on both sides: no
 * title is compared, so a yearly text (budget, social security) cannot land on another year.
 *
 * Fail-closed: a page naming several dossiers, or a file name held by two of our dossiers,
 * gives no link at all.
 */

const DOSSIER_PATH = /\/dossier-legislatif\/([a-z0-9_-]+)\.html/i;
const DOSSIER_HREF = /href="[^"]*\/dossier-legislatif\/([a-z0-9_-]+)\.html[^"]*"/gi;

/** `pjlf2027` for `http://www.senat.fr/dossier-legislatif/pjlf2027.html`. */
export function senateDossierKey(url: string | null | undefined): string | null {
  const match = DOSSIER_PATH.exec(url ?? "");
  return match ? match[1]!.toLowerCase() : null;
}

/** The dossier a scrutin page links to, when it links to exactly one. */
export function extractSenateDossierKey(html: string): string | null {
  const keys = new Set([...html.matchAll(DOSSIER_HREF)].map((match) => match[1]!.toLowerCase()));
  return keys.size === 1 ? [...keys][0]! : null;
}

/** File name of the Sénat dossier → id of our dossier, without the names two dossiers share. */
export function buildSenateDossierIndex(
  dossiers: { id: string; senatUrl: string | null }[]
): Map<string, string> {
  const index = new Map<string, string>();
  const shared = new Set<string>();
  for (const dossier of dossiers) {
    const key = senateDossierKey(dossier.senatUrl);
    if (!key) continue;
    if (index.has(key) && index.get(key) !== dossier.id) shared.add(key);
    index.set(key, dossier.id);
  }
  for (const key of shared) index.delete(key);
  return index;
}

export interface SenateScrutinState {
  title: string;
  type: string | null;
  dossierLegislatifId: string | null;
}

/**
 * What a fresh read of the official page changes on a stored scrutin: the title (entities
 * decoded), the type recomputed from it, and the dossier. A dossier is set or corrected,
 * never removed: a page we cannot match says nothing about the link already held.
 */
export function planSenateScrutinRefresh(
  stored: SenateScrutinState,
  fresh: { title: string; type: string; dossierId: string | null }
): Partial<SenateScrutinState> | null {
  const changes: Partial<SenateScrutinState> = {};
  if (fresh.title !== stored.title) changes.title = fresh.title;
  if (fresh.type !== stored.type) changes.type = fresh.type;
  if (fresh.dossierId && fresh.dossierId !== stored.dossierLegislatifId) {
    changes.dossierLegislatifId = fresh.dossierId;
  }
  return Object.keys(changes).length > 0 ? changes : null;
}
