import { normalizeNameQuery } from "@/lib/search/name-normalize";
import type { PopularIndexResponse, PopularPolitician } from "@/lib/search/popular-index-types";

/**
 * Recherche instantanée des personnes les plus connues, dans le navigateur.
 *
 * La palette charge l'index à son ouverture (environ 100 Ko gzip, une entrée CDN partagée), puis
 * cherche à chaque frappe sans aller-retour serveur. Le serveur reste la source de vérité : sa
 * réponse remplace les résultats locaux dès qu'elle arrive, et lui seul couvre la longue traîne.
 *
 * Orama est importé dynamiquement, pour ne rien ajouter au bundle des pages qui n'ouvrent jamais
 * la palette.
 */

type OramaModule = typeof import("@orama/orama");
type PopularDb = Awaited<ReturnType<typeof buildDb>>;

const INDEX_URL = "/api/search/popular";
/** Résultats Orama examinés avant le reclassement par notoriété. */
const CANDIDATES = 20;
/** En dessous, une faute tolérée transforme « le » ou « pen » en dizaines de faux positifs. */
const MIN_LENGTH_FOR_TYPOS = 4;

let ready: { db: PopularDb; orama: OramaModule } | null = null;
let entries: PopularPolitician[] = [];
let loading: Promise<boolean> | null = null;

async function buildDb(orama: OramaModule, politicians: PopularPolitician[]) {
  const db = orama.create({
    schema: { name: "string" } as const,
    components: {
      // Les noms arrivent déjà normalisés (minuscules, sans accents) : pas de racinisation, qui
      // tronquerait les patronymes, et pas de mots vides, « le » de « le pen » compte.
      tokenizer: { stemming: false, stopWords: false },
    },
  });
  await orama.insertMultiple(
    db,
    politicians.map((p, i) => ({ id: String(i), name: normalizeNameQuery(p.fullName) })),
    500
  );
  return db;
}

/**
 * Charge l'index une seule fois par onglet. Renvoie false si le réseau ou l'import échoue : la
 * palette retombe alors sur le serveur seul, comme avant.
 */
export function loadPopularIndex(): Promise<boolean> {
  if (ready) return Promise.resolve(true);
  if (loading) return loading;
  loading = (async () => {
    try {
      const [orama, res] = await Promise.all([import("@orama/orama"), fetch(INDEX_URL)]);
      if (!res.ok) throw new Error(`index ${res.status}`);
      const data = (await res.json()) as PopularIndexResponse;
      entries = data.politicians;
      ready = { db: await buildDb(orama, entries), orama };
      return true;
    } catch {
      loading = null; // une prochaine ouverture réessaiera
      return false;
    }
  })();
  return loading;
}

export function isPopularIndexReady(): boolean {
  return ready !== null;
}

/**
 * Les personnes connues qui correspondent à la saisie, les plus connues d'abord à pertinence
 * proche. Tableau vide tant que l'index n'est pas chargé.
 */
export function searchPopular(rawQuery: string, limit: number): PopularPolitician[] {
  if (!ready) return [];
  const term = normalizeNameQuery(rawQuery);
  if (term.length < 2) return [];

  const result = ready.orama.search(ready.db, {
    term,
    properties: ["name"],
    tolerance: term.length >= MIN_LENGTH_FOR_TYPOS ? 1 : 0,
    // Tous les mots tapés doivent se retrouver : « jean luc » ne doit pas lister tous les Jean.
    threshold: 0,
    limit: CANDIDATES,
  });
  // Sans composant asynchrone, Orama 3 répond de façon synchrone.
  if (result instanceof Promise) return [];

  return result.hits
    .map((hit) => {
      const entry = entries[Number(hit.id)]!;
      // La pertinence domine ; la notoriété (0-1000) départage les correspondances voisines.
      return { entry, rank: hit.score * (1 + entry.score / 1000) };
    })
    .sort((a, b) => b.rank - a.rank)
    .slice(0, limit)
    .map(({ entry }) => entry);
}

/** Pour les tests : repartir d'un état vierge. */
export function resetPopularIndexForTests(): void {
  ready = null;
  loading = null;
  entries = [];
}
