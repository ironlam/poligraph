import { expenseRegisters } from "@/lib/budget/registers";
import { MunicipalSource } from "@/components/budget/PublishedStatements";
import Link from "next/link";
import { parsePagination } from "@/lib/api/pagination";
import { getBudgetEdition } from "@/lib/budget/edition";
import {
  cities,
  cityLabel,
  dateLabel,
  euros,
  matchesBudgetQuery,
  purchasesHref,
  purchasesPath,
} from "@/lib/budget/explorer";
import { NationalMarkets, type SearchFields } from "@/components/budget/NationalMarkets";
import { listingRobotsMetadata } from "@/lib/seo/listing-robots";

type Props = { searchParams: Promise<SearchFields> };
export async function generateMetadata({ searchParams }: Props) {
  return {
    title: "Achats publics et frais de mandat",
    alternates: { canonical: purchasesPath },
    ...listingRobotsMetadata(Object.keys(await searchParams).length > 0),
  };
}
const control = "mt-1 block min-h-11 w-full rounded-md border bg-background px-3 text-base";
const link = "inline-flex min-h-11 items-center text-sm font-semibold text-link underline";
const pageSize = 10;

async function Fees({ params }: { params: SearchFields }) {
  const data = await getBudgetEdition();
  const city = cities.find((c) => c.code === params.territoire);
  const annualFees = data.municipalFees.rows.find((row) => row.code === city?.code);
  const query = typeof params.q === "string" ? params.q : "";
  const registers = expenseRegisters(data).filter(
    (r) =>
      (!params.territoire || r.code === params.territoire) &&
      (!params.registre || r.source === params.registre)
  );
  const rows = registers.flatMap((reg) =>
    reg.rows
      .filter(
        (row) =>
          (params.notes !== "1" || row.noteAmount !== null) &&
          (!params.elu ||
            row.official?.trim().replace(/\s+/g, " ").toLocaleUpperCase("fr") === params.elu) &&
          matchesBudgetQuery(
            query,
            row.official ?? "",
            row.title,
            row.date,
            reg.title,
            cities.find((c) => c.code === reg.code)?.name ?? ""
          )
      )
      .map((row) => ({
        ...row,
        register: reg.title,
        city: cities.find((c) => c.code === reg.code)?.name,
      }))
  );
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(
    pages,
    parsePagination(new URLSearchParams({ page: params.page ?? "1" })).page
  );
  const pageHref = (n: number) =>
    purchasesHref(params.territoire ?? "", "frais") +
    "&" +
    new URLSearchParams({
      q: query,
      page: String(n),
      elu: params.elu ?? "",
      registre: params.registre ?? "",
      notes: params.notes ?? "",
    });
  return (
    <>
      <form className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4">
        <input type="hidden" name="vue" value="frais" />
        <label>
          Collectivité
          <select className={control} name="territoire" defaultValue={city?.code ?? ""}>
            <option value="">Toutes les collectivités</option>
            {cities.map((c) => (
              <option key={c.code} value={c.code}>
                {cityLabel(c)}
              </option>
            ))}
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
      {annualFees && city && (
        <section className="space-y-2">
          <h2 className="font-display text-2xl font-bold">
            {cityLabel(city)} · Frais inscrits au budget principal en {data.municipalFees.year}
          </h2>
          <dl className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ["Frais de mission et de déplacement des élus", annualFees.mission],
                ["Frais de représentation du maire", annualFees.representation],
              ] as const
            ).map(([label, amount]) => (
              <div key={label} className="rounded-xl border bg-card p-4">
                <dt>{label}</dt>
                <dd className="text-xl font-bold">
                  {amount === null ? "Ligne absente de la balance" : euros(amount / 100)}
                </dd>
              </div>
            ))}
          </dl>
          <p>
            La DGFiP publie un montant annuel par compte. Le détail par personne et le nombre de
            justificatifs nécessitent un registre distinct.
          </p>
          <a className={link} href={annualFees.source}>
            Vérifier les lignes comptables · DGFiP
          </a>
        </section>
      )}
      <section>
        <h2 className="font-display text-2xl font-bold">
          {city && cityLabel(city) + " · "}Frais de mandat publiés
        </h2>
        <p className="my-2 text-sm text-muted-foreground">
          {registers.length
            ? "Relevé des publications au " + dateLabel(data.asOf) + "."
            : "Aucun registre de frais recensé pour cette collectivité dans cette édition."}
        </p>
        <div className="flex flex-wrap gap-x-4">
          {registers.map((reg) => (
            <a key={reg.source} className={link} href={reg.source}>
              {cities.find((c) => c.code === reg.code)?.name} · {reg.title}
            </a>
          ))}
        </div>
        <MunicipalSource code={city?.code} />
        {registers.map(
          (r) =>
            r.evidence && (
              <p key={r.source}>
                <a className={link} href={r.evidence.url}>
                  {r.evidence.label}
                </a>{" "}
                · {r.evidence.description}
              </p>
            )
        )}
        {(registers.length > 0 || query) && (
          <p>
            {rows.length} ligne{rows.length > 1 ? "s" : ""} pour cette sélection
            {params.elu && " · " + params.elu}
          </p>
        )}
        <ul className="mt-2 divide-y border-y">
          {rows.slice((page - 1) * pageSize, page * pageSize).map((row, i) => (
            <li className="py-3" key={i}>
              <div className="flex flex-wrap justify-between gap-2">
                <span className="text-sm text-muted-foreground">
                  {row.city} · {dateLabel(row.date)} · {row.register}
                </span>
                <strong>{euros(row.amount)}</strong>
              </div>
              <p>
                {row.official && !row.title.includes(row.official) && row.official + " · "}
                {row.title}
              </p>
              {row.noteAmount !== null && (
                <p className="text-sm">Dont note de frais · {euros(row.noteAmount)}</p>
              )}
              {row.receipt && (
                <a className={link} href={row.receipt}>
                  Justificatif publié (PDF)
                </a>
              )}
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

export default async function Purchases({ searchParams }: Props) {
  const params = await searchParams;
  const fees = params.vue === "frais";
  return (
    <>
      <header>
        <h1 className="font-display text-3xl font-bold sm:text-4xl">Achats et frais de mandat</h1>
      </header>
      <nav aria-label="Type de publication" className="flex gap-5">
        <Link
          className={link}
          aria-current={!fees ? "page" : undefined}
          href={params.territoire ? purchasesHref(params.territoire) : purchasesPath}
        >
          Marchés publics
        </Link>
        <Link
          className={link}
          aria-current={fees ? "page" : undefined}
          href={purchasesHref(params.territoire ?? "", "frais")}
        >
          Frais de mandat
        </Link>
      </nav>
      {fees ? await Fees({ params }) : <NationalMarkets params={params} />}
    </>
  );
}
