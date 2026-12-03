import { parseReturn } from "./listing-return";

const STORAGE_KEY = "poligraph:affair-return:v1";
const CHANGE_EVENT = "poligraph:affair-return-change";
const MAX_AGE_MS = 30 * 60 * 1000;
/** Key in `history.state` binding a browser history entry to the stored visit it came from. */
const HISTORY_KEY = "poligraphAffairReturn";

export interface AffairNavigationContext {
  retour: string;
  rn: string | null;
}

/** Bounded tab-local history: one entry per click, later bound to its browser history entry. */
export function saveAffairNavigation(href: string, context: AffairNavigationContext): void {
  try {
    const now = Date.now();
    let previous = [];
    try {
      const stored = JSON.parse(readAffairNavigationSnapshot() ?? "[]");
      if (Array.isArray(stored)) previous = stored;
    } catch {
      /* Start a fresh history after corrupt storage. */
    }
    const entries = previous.filter(
      (entry) =>
        typeof entry?.savedAt === "number" &&
        now >= entry.savedAt &&
        now - entry.savedAt < MAX_AGE_MS
    );
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        ...entries.slice(-19),
        { id: newEntryId(now), href, ...context, savedAt: now },
      ])
    );
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    // Storage disabled: the clean href remains usable and return falls back to /affaires.
  }
}

function newEntryId(now: number): string {
  return `${now.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function readAffairNavigationEntryId(): string | null {
  try {
    const id: unknown = window.history.state?.[HISTORY_KEY];
    return typeof id === "string" ? id : null;
  } catch {
    return null;
  }
}

/**
 * Binds the current history entry to the latest visit saved for this pathname,
 * so back/forward restores each entry's own perimeter. Next keeps custom
 * `history.state` keys on traversal (preserveCustomHistoryState).
 */
export function bindAffairNavigationToHistory(pathname: string): void {
  if (readAffairNavigationEntryId()) return;
  try {
    const entries = JSON.parse(readAffairNavigationSnapshot() ?? "[]");
    if (!Array.isArray(entries)) return;
    const latest = [...entries]
      .reverse()
      .find((entry) => entry?.href === pathname && typeof entry?.id === "string");
    if (!latest) return;
    window.history.replaceState({ ...window.history.state, [HISTORY_KEY]: latest.id }, "");
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    /* Without history binding, the latest visit for this pathname still applies. */
  }
}

export function readAffairNavigationSnapshot(): string | null {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function subscribeAffairNavigation(listener: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, listener);
  window.addEventListener("storage", listener);
  window.addEventListener("popstate", listener);
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener);
    window.removeEventListener("storage", listener);
    window.removeEventListener("popstate", listener);
  };
}

/** The historic URL wins for already shared links. Both inputs pass the same filter whitelist. */
export function resolveAffairNavigation(
  pathname: string,
  params: Pick<URLSearchParams, "get" | "has">,
  snapshot: string | null,
  entryId: string | null = null,
  now = Date.now()
): AffairNavigationContext {
  let retour: string | null = null;
  let rn: string | null = null;
  if (params.has("retour") || params.has("rn")) {
    retour = params.get("retour");
    rn = params.get("rn");
  } else if (snapshot) {
    try {
      const entries = JSON.parse(snapshot);
      const visits = Array.isArray(entries)
        ? entries.filter((entry) => entry?.href === pathname)
        : [];
      // A bound history entry reads its own visit; an unbound one, the latest.
      const stored = entryId
        ? visits.find((entry) => entry?.id === entryId)
        : visits[visits.length - 1];
      if (
        stored?.href === pathname &&
        typeof stored.savedAt === "number" &&
        now >= stored.savedAt &&
        now - stored.savedAt < MAX_AGE_MS
      ) {
        retour = typeof stored.retour === "string" ? stored.retour : null;
        rn = typeof stored.rn === "string" ? stored.rn : null;
      }
    } catch {
      /* Corrupt storage is no navigation context. */
    }
  }
  const parsed = parseReturn(retour, rn);
  return {
    retour: parsed.href.split("?")[1] ?? "",
    rn: parsed.count === null ? null : String(parsed.count),
  };
}
