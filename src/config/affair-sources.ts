const VERIFIED_AFFAIR_PRESS_HOSTS = new Set([
  "lemonde.fr",
  "mediapart.fr",
  "afp.com",
  "lefigaro.fr",
  "liberation.fr",
  "francetvinfo.fr",
  "franceinfo.fr",
  "reuters.com",
  "apnews.com",
  "lnc.nc",
  "outremers360.com",
]);

// Sites éditoriaux vérifiés lors de la veille du 2 décembre 2026 : presse
// régionale (ACPM), médias audiovisuels locaux (Arcom) et rédaction InfoNormandie.
// Leurs sous-domaines commerciaux ou contributifs ne sont pas admis par défaut.
const VERIFIED_AFFAIR_PRESS_EXACT_HOSTS = new Set([
  "leparisien.fr",
  "sudouest.fr",
  "ouest-france.fr",
  "infonormandie.com",
  "moselle.tv",
  "radiomelodie.com",
  "demoisellefm.com",
  // Admission éditoriale du 14 décembre 2026 après vérification de l’éditeur.
  // France-Guyane (Presse Antilles Guyane), Journal de Mayotte (BARA),
  // Le Canard enchaîné (Éditions Maréchal) et Actu-Juridique (Lextenso).
  "franceguyane.fr",
  "lejournaldemayotte.yt",
  "lecanardenchaine.fr",
  "actu-juridique.fr",
  // Admission éditoriale du 19 décembre 2026 après vérification des mentions légales.
  "zinfos974.com",
  "imazpress.com",
]);

/** Sources journalistiques admises pour ajouter un fait judiciaire à une fiche. */
export function isVerifiedAffairPressUrl(rawUrl: string): boolean {
  try {
    const hostname = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, "");
    return (
      VERIFIED_AFFAIR_PRESS_EXACT_HOSTS.has(hostname) ||
      [...VERIFIED_AFFAIR_PRESS_HOSTS].some(
        (allowed) => hostname === allowed || hostname.endsWith(`.${allowed}`)
      )
    );
  } catch {
    return false;
  }
}

export interface AffairPressEventSource {
  url: string;
  title: string;
  publisher: string;
  publishedAt: Date | null;
  excerpt?: string | null;
}

/** Selects only provenance complete enough for a HIGH-risk public timeline proposal. */
export function findVerifiedAffairPressEventSource<T extends AffairPressEventSource>(
  sources: readonly T[]
): T | null {
  return (
    sources.find(
      (source) =>
        isVerifiedAffairPressUrl(source.url) &&
        source.publishedAt instanceof Date &&
        !Number.isNaN(source.publishedAt.getTime()) &&
        source.title.trim().length > 0 &&
        source.publisher.trim().length > 0 &&
        Boolean(source.excerpt?.trim()) &&
        source.excerpt!.trim().length <= 500
    ) ?? null
  );
}
