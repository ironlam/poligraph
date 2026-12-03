import { parseReturn } from "./listing-return";

const STORAGE_KEY = "poligraph:affair-return:v1";
const CHANGE_EVENT = "poligraph:affair-return-change";
const MAX_AGE_MS = 30 * 60 * 1000;

export interface AffairNavigationContext {
  retour: string;
  rn: string | null;
}

/** Bounded tab-local history, scoped by destination to preserve back/forward navigation. */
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
        entry?.href !== href &&
        typeof entry?.savedAt === "number" &&
        now >= entry.savedAt &&
        now - entry.savedAt < MAX_AGE_MS
    );
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([...entries.slice(-19), { href, ...context, savedAt: now }])
    );
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    // Storage disabled: the clean href remains usable and return falls back to /affaires.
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
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

/** The historic URL wins for already shared links. Both inputs pass the same filter whitelist. */
export function resolveAffairNavigation(
  pathname: string,
  params: Pick<URLSearchParams, "get" | "has">,
  snapshot: string | null,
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
      const stored = Array.isArray(entries)
        ? entries.find((entry) => entry?.href === pathname)
        : null;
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
