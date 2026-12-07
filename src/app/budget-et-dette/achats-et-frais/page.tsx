import { parsePagination } from "@/lib/api/pagination";
import Link from "next/link";
import data from "@/data/budget/snapshot.json";
import {
  cities,
  dateLabel,
  euros,
  matchesBudgetQuery,
  purchasesHref,
  purchasesPath,
} from "@/lib/budget/explorer";

export const metadata = {
  title: "Achats publics et frais de mandat",
  alternates: { canonical: purchasesPath },
};
const control = "mt-1 block min-h-11 w-full rounded-md border bg-background px-3 text-base";
const link = "inline-flex min-h-11 items-center text-sm font-semibold text-link underline";
const pageSize = 10;

export default async function Purchases({
  searchParams,
}: {
  searchParams: Promise<{ territoire?: string; vue?: string; q?: string; page?: string }>;
}) {
  const params = await searchParams;
  const city = cities.find((c) => c.code === params.territoire);
  const fees = params.vue === "frais";
  const view = fees ? "frais" : "marches";
  const query = typeof params.q === "string" ? params.q : "";
  const contracts = data.contracts.filter((entry) => !city || entry.code === city.code);
  const registers = data.expenses.filter((entry) => !city || entry.code === city.code);
  const names = new Map(cities.map((c) => [c.code, c.name]));
  const feesRows = registers
    .flatMap((reg) =>
      reg.rows.map((row) => ({ ...row, register: reg.title, city: names.get(reg.code) }))
    )
    .filter((row) => matchesBudgetQuery(query, row.title, row.date, row.register, row.city ?? ""));
  const marketRows = contracts
    .flatMap((entry) => entry.rows.map((row) => ({ ...row, city: names.get(entry.code) })))
    .sort((a, b) => b.date.localeCompare(a.date))
    .filter((row) =>
      matchesBudgetQuery(
        query,
        row.title,
        row.ref,
        row.city ?? "",
        ...row.holders.flatMap((h) => [h.id, h.name ?? ""])
      )
    );
  const count = fees ? feesRows.length : marketRows.length;
  const pages = Math.max(1, Math.ceil(count / pageSize));
  const page = Math.min(
    pages,
    parsePagination(
      new URLSearchParams({ page: typeof params.page === "string" ? params.page : "1" })
    ).page
  );
  const start = (page - 1) * pageSize;
  const pageHref = (n: number) =>
    purchasesHref(city?.code ?? "", view) +
    "&" +
    new URLSearchParams({ q: query, page: String(n) });
  return (
    <>
      <header>
        <h1 className="font-display text-3xl font-bold sm:text-4xl">Achats et frais de mandat</h1>
        <p className="mt-2 text-muted-foreground">
          Publications des collectivités consultées le {dateLabel(data.asOf)}.
        </p>
      </header>
      <form className="grid items-end gap-3 rounded-xl border bg-card p-4 sm:grid-cols-[1fr_1fr_1fr_auto]">
        <label>
          Collectivité
          <select className={control} name="territoire" defaultValue={city?.code ?? ""}>
            <option value="">Toutes les collectivités</option>
            {cities.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Publication
          <select className={control} name="vue" defaultValue={view}>
            <option value="marches">Marchés publics</option>
            <option value="frais">Frais de mandat</option>
          </select>
        </label>
        <label>
          Rechercher dans les lignes
          <input name="q" type="search" defaultValue={query} className={control} />
        </label>
        <button className="min-h-11 rounded-md bg-primary px-4 font-bold text-primary-foreground">
          Afficher
        </button>
      </form>
      <section aria-labelledby="publication">
        <h2 id="publication" className="font-display text-2xl font-bold">
          {city ? city.name + " · " : ""}
          {fees ? "Frais de mandat publiés" : "Marchés publics notifiés"}
        </h2>
        {fees ? (
          <p className="my-2 text-sm text-muted-foreground">
            {registers.length
              ? "Le périmètre et les dates figurent dans chaque registre. Les justificatifs sont accessibles lorsque la collectivité les publie."
              : "Aucun registre de frais recensé pour cette collectivité dans cette édition."}
          </p>
        ) : (
          <p className="my-2 text-sm text-muted-foreground">
            Les dix dernières notifications par acheteur lors du relevé
            {city ? " (SIRET " + city.siret + ")" : ""}. Le montant déclaré peut couvrir plusieurs
            années et différer des sommes effectivement payées.
          </p>
        )}
        <div className="flex flex-wrap gap-x-4">
          {fees ? (
            registers.map((reg) => (
              <a key={reg.source} className={link} href={reg.source}>
                {names.get(reg.code)} · {reg.title}
              </a>
            ))
          ) : (
            <details>
              <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-link underline">
                Consulter les marchés au-delà de la sélection
              </summary>
              {contracts.map((c) => (
                <a key={c.code} className={link + " mr-4"} href={c.source}>
                  {names.get(c.code)} · registre officiel
                </a>
              ))}
            </details>
          )}
        </div>
        {(count > 0 || query) && (
          <p className="mt-4 text-sm">
            {count} ligne{count > 1 ? "s" : ""} pour cette sélection
          </p>
        )}
        <ul className="mt-2 divide-y border-y">
          {fees
            ? feesRows.slice(start, start + pageSize).map((row, i) => (
                <li className="py-3" key={start + i}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                    <span className="text-sm text-muted-foreground">
                      {row.city} · {dateLabel(row.date)} · {row.register}
                    </span>
                    <strong className="tabular-nums">{euros(row.amount)}</strong>
                  </div>
                  <p className="mt-1 break-words">{row.title}</p>
                  {row.receipt && (
                    <a className={link} href={row.receipt}>
                      Justificatif publié (PDF)
                    </a>
                  )}
                </li>
              ))
            : marketRows.slice(start, start + pageSize).map((row, i) => (
                <li className="py-3" key={row.ref + i}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                    <span className="text-sm text-muted-foreground">
                      {row.city} · {dateLabel(row.date)} · {row.months} mois
                    </span>
                    <strong className="tabular-nums">{euros(row.amount)}</strong>
                  </div>
                  <p className="mt-1 break-words">{row.title}</p>
                  <details className="text-sm">
                    <summary className="inline-flex min-h-11 cursor-pointer items-center text-link underline">
                      Consulter le marché {row.ref}
                    </summary>
                    <p>Titulaires déclarés</p>
                    <ul>
                      {row.holders.map((h) => (
                        <li key={h.id}>
                          {h.directory ? (
                            <a className={link} href={h.directory}>
                              {h.name ?? h.id}
                            </a>
                          ) : (
                            h.id
                          )}
                        </li>
                      ))}
                    </ul>
                    {!row.holders.length && <p>Identifiant non renseigné.</p>}
                    <a className={link} href={row.source}>
                      Fiche source et modifications déclarées
                    </a>
                  </details>
                </li>
              ))}
        </ul>
        {pages > 1 && (
          <nav aria-label="Pages du registre" className="mt-3 flex items-center gap-5">
            {page > 1 && (
              <Link className={link} href={pageHref(page - 1)}>
                Précédente
              </Link>
            )}
            <span>
              Page {page} sur {pages}
            </span>
            {page < pages && (
              <Link className={link} href={pageHref(page + 1)}>
                Suivante
              </Link>
            )}
          </nav>
        )}
      </section>
    </>
  );
}
