import Link from "next/link";
import {
  purchasesPath,
  dateLabel,
  euros,
  cities,
  cityLabel,
  largeCities,
} from "@/lib/budget/explorer";
import {
  buyerLegalName,
  isBuyerId,
  lastMarketPage,
  marketDataset,
  marketPageSize,
  searchBuyers,
  searchMarkets,
} from "@/lib/budget/markets";

export type SearchFields = Record<string, string | undefined>;
const input = "mt-1 block min-h-11 w-full rounded-md border bg-background px-3";
const link = "inline-flex min-h-11 items-center text-link underline";
function href(fields: SearchFields) {
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(fields)) if (typeof v === "string" && v) query.set(k, v);
  return purchasesPath + "?" + query;
}

export async function NationalMarkets({ params }: { params: SearchFields }) {
  const name = typeof params.acheteur === "string" ? params.acheteur.trim().slice(0, 160) : "";
  const type = params.type === "etat" || params.type === "commune" ? params.type : "tous";
  const known = cities.find((c) => c.code === params.territoire);
  const commune =
    !known &&
    typeof params.territoire === "string" &&
    /^(?:\d{5}|2[AB]\d{3})$/.test(params.territoire)
      ? params.territoire
      : undefined;
  const id =
    params.id && isBuyerId(params.id)
      ? params.id
      : isBuyerId(name)
        ? name
        : (known?.siret.slice(0, 9) ??
          (isBuyerId(params.territoire ?? "") ? params.territoire : undefined));
  const object = typeof params.objet === "string" ? params.objet.trim().slice(0, 160) : "";
  const year = /^\d{4}$/.test(params.annee ?? "") ? params.annee! : "";
  const page = Math.max(
    1,
    Math.min(Number.parseInt(params.page ?? "1", 10) || 1, id ? lastMarketPage : 1000)
  );
  const search = { acheteur: name, type, territoire: params.territoire };
  const lookup = !id && (name.length >= 2 || Boolean(commune));
  const [markets, buyerName, buyers] = await Promise.all([
    id ? searchMarkets(id, object, year, page).catch(() => null) : null,
    id ? buyerLegalName(id) : null,
    lookup ? searchBuyers(name, type, page, commune).catch(() => null) : null,
  ]);
  let content;
  if (id && markets) {
    const pages = Math.ceil(markets.total_count / marketPageSize);
    const pagination = { ...search, id, objet: object, annee: year };
    content = (
      <section className="space-y-3">
        <h2 className="font-display text-2xl font-bold">Marchés · {buyerName ?? id}</h2>
        <a
          className={link}
          href={
            "https://annuaire-entreprises.data.gouv.fr/" +
            (id.length === 9 ? "entreprise/" : "etablissement/") +
            id
          }
        >
          Vérifier l’identité de l’acheteur · {id}
        </a>
        <p>
          {id.length === 9
            ? "Tous les établissements portant ce SIREN sont inclus."
            : "La sélection porte sur ce SIRET."}{" "}
          Les services dotés d’un autre SIREN se consultent séparément.
        </p>
        <form className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="id" value={id} />
          <label>
            Objet du marché
            <input name="objet" defaultValue={object} maxLength={160} className={input} />
          </label>
          <label>
            Année de notification
            <input
              name="annee"
              defaultValue={year}
              inputMode="numeric"
              pattern="[0-9]{4}"
              maxLength={4}
              placeholder="Toutes"
              className={input}
            />
          </label>
          <button className={link}>Filtrer</button>
        </form>
        <p>
          {markets.total_count.toLocaleString("fr-FR")} marchés pour cette sélection.{" "}
          <a className={link} href={markets.csv}>
            Télécharger la sélection complète (CSV)
          </a>
        </p>
        <ul className="divide-y border-y">
          {markets.results.map((r) => (
            <li key={r.recordid} className="py-3">
              <div className="flex flex-wrap justify-between gap-2 text-sm">
                <span>
                  {r.datenotification && dateLabel(r.datenotification)} · {r.acheteur_id}
                </span>
                <strong>{r.montant === null ? "Montant non renseigné" : euros(r.montant)}</strong>
              </div>
              <p className="my-1">{r.objet}</p>
              <details>
                <summary className="min-h-11 cursor-pointer py-2 text-link underline">
                  Marché {r.id}
                </summary>
                {r.dureemois !== null && <p>Durée déclarée · {r.dureemois} mois</p>}
                {[
                  [r.titulaire_id_1, r.titulaire_typeidentifiant_1],
                  [r.titulaire_id_2, r.titulaire_typeidentifiant_2],
                  [r.titulaire_id_3, r.titulaire_typeidentifiant_3],
                ]
                  .filter(([id]) => id && !["CDL", "INX", "MQ"].includes(id))
                  .map(([id, type], i) => (
                    <p key={i}>
                      Titulaire ·{" "}
                      {type === "SIRET" && id && /^\d{14}$/.test(id) ? (
                        <a
                          className={link}
                          href={"https://annuaire-entreprises.data.gouv.fr/etablissement/" + id}
                        >
                          {id}
                        </a>
                      ) : (
                        id
                      )}
                    </p>
                  ))}
                <a className={link} href={marketDataset + "/records/" + r.recordid}>
                  Fiche source et modifications
                </a>
              </details>
            </li>
          ))}
        </ul>
        <nav className="flex items-center gap-4" aria-label="Pages des marchés">
          {page > 1 && (
            <Link className={link} href={href({ ...pagination, page: String(page - 1) })}>
              Précédente
            </Link>
          )}
          {pages > 0 && (
            <span>
              Page {page} sur {pages}
            </span>
          )}
          {page < Math.min(pages, lastMarketPage) && (
            <Link className={link} href={href({ ...pagination, page: String(page + 1) })}>
              Suivante
            </Link>
          )}
        </nav>
        {pages > lastMarketPage && (
          <p>
            L’API permet de parcourir les 10 000 premières lignes. Affinez la sélection ou utilisez
            le CSV pour la consulter en entier.
          </p>
        )}
      </section>
    );
  } else if (buyers) {
    content = (
      <section>
        <h2 className="font-display text-2xl font-bold">Choisir l’organisme acheteur</h2>
        {!buyers.results.length && <p>Aucun organisme trouvé pour cette recherche.</p>}
        <ul className="divide-y">
          {buyers.results.map((b) => (
            <li key={b.siren}>
              <Link className={link} href={href({ ...search, id: b.siren })}>
                {b.nom_complet} · {b.siren} · {b.siege.code_postal} {b.siege.libelle_commune}
              </Link>
            </li>
          ))}
        </ul>
        <nav className="flex gap-4" aria-label="Pages des acheteurs">
          {page > 1 && (
            <Link className={link} href={href({ ...search, page: String(page - 1) })}>
              Précédente
            </Link>
          )}
          {page < buyers.total_pages && (
            <Link className={link} href={href({ ...search, page: String(page + 1) })}>
              Suivante
            </Link>
          )}
        </nav>
      </section>
    );
  } else if (id || lookup) {
    content = (
      <p role="status">
        Le registre officiel est temporairement indisponible.{" "}
        <a
          href={
            id
              ? "https://data.economie.gouv.fr/explore/dataset/decp-2022-marches-valides/"
              : "https://annuaire-entreprises.data.gouv.fr/"
          }
          className={link}
        >
          Consulter la source
        </a>
      </p>
    );
  }
  return (
    <>
      <form className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4">
        <label className="min-w-0 flex-auto">
          Nom de l’acheteur, SIREN ou SIRET
          <input
            required
            minLength={2}
            maxLength={160}
            name="acheteur"
            type="search"
            defaultValue={name || id}
            placeholder="Brest, ministère de la Justice…"
            className={input}
          />
        </label>
        <label>
          Type d’organisme
          <select className={input} name="type" defaultValue={type}>
            <option value="tous">Communes et services de l’État</option>
            <option value="commune">Commune</option>
            <option value="etat">Ministère ou service de l’État</option>
          </select>
        </label>
        <button className="min-h-11 rounded-md bg-primary px-4 font-bold text-primary-foreground">
          Rechercher l’acheteur
        </button>
      </form>
      <p className="text-sm text-muted-foreground">
        Les données essentielles de la commande publique recensent les notifications publiées selon
        le standard de 2022, en vigueur depuis 2024. Un montant notifié peut être un plafond sur
        plusieurs années.
      </p>
      {!id && !lookup && (
        <form className="flex flex-wrap items-end gap-3">
          <label>
            Marchés des villes de 100 000 habitants ou plus
            <select className={input} name="territoire" required defaultValue="">
              <option value="" disabled>
                Choisir une ville
              </option>
              {largeCities.map((city) => (
                <option key={city.code} value={city.code}>
                  {cityLabel(city)}
                </option>
              ))}
            </select>
          </label>
          <button className={link}>Voir les marchés</button>
        </form>
      )}
      {content}
    </>
  );
}
