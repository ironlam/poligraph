import { expenseRegisters } from "@/lib/budget/registers";
import { PublishedStatements, MunicipalSource } from "@/components/budget/PublishedStatements";
import Link from "next/link";
import { getBudgetEdition } from "@/lib/budget/edition";
import { dateLabel, euros, purchasesHref, cities, cityLabel } from "@/lib/budget/explorer";
import { ministryRanking, officialRanking } from "@/lib/budget/rankings";
import { BUDGET_PATH } from "@/config/budget-navigation";
import { listingRobotsMetadata } from "@/lib/seo/listing-robots";

type Props = { searchParams: Promise<Record<string, string | undefined>> };
export async function generateMetadata({ searchParams }: Props) {
  return {
    title: "Classements des dépenses publiques",
    alternates: { canonical: BUDGET_PATH + "/classements" },
    ...listingRobotsMetadata(Object.keys(await searchParams).length > 0),
  };
}
const input = "mt-1 block min-h-11 min-w-0 w-full rounded-md border bg-background px-3";
const link = "text-link underline";
export default async function Rankings({ searchParams }: Props) {
  const [data, params] = await Promise.all([getBudgetEdition(), searchParams]);
  const years = [...data.years].sort((a, b) => b.year - a.year);
  const year = years.find((y) => String(y.year) === params.annee) ?? years[0]!;
  const ministries = ministryRanking(year.programmes);
  const registers = expenseRegisters(data).filter((r) => r.rows.some((row) => row.official));
  const reg = registers.find((r) => r.source === params.registre) ?? registers[0];
  const hasNotes = reg?.rows.some((row) => row.noteAmount !== null);
  const order =
    hasNotes && params.tri === "notes" ? "notes" : params.tri === "nombre" ? "count" : "amount";
  const leaders = reg ? officialRanking(reg.rows, order) : [];
  const cityRows = data.municipalFees.rows
    .flatMap((row) => {
      const city = cities.find((c) => c.code === row.code);
      return city ? [{ ...row, name: cityLabel(city) }] : [];
    })
    .sort(
      (a, b) =>
        (b.mission ?? -Infinity) - (a.mission ?? -Infinity) || a.name.localeCompare(b.name, "fr")
    );
  return (
    <>
      <header>
        <h1 className="font-display text-3xl font-bold sm:text-4xl">
          Classements des dépenses publiques
        </h1>
        <p className="mt-2">Relevé des sources au {dateLabel(data.asOf)}.</p>
        <div className="mt-3 flex flex-wrap gap-4 text-sm">
          <Link className={link} href={BUDGET_PATH + "/subventions"}>
            Classements des bénéficiaires de subventions
          </Link>
          <Link className={link} href={BUDGET_PATH + "/organismes-et-rapports#conseils"}>
            Frais des conseils départementaux et régionaux
          </Link>
        </div>
      </header>
      <section className="space-y-3">
        <h2 className="font-display text-2xl font-bold">Dépenses constatées par ministère</h2>
        <form className="flex items-end gap-3">
          <label>
            Exercice
            <select className={input} name="annee" defaultValue={year.year}>
              {years.map((y) => (
                <option key={y.year}>{y.year}</option>
              ))}
            </select>
          </label>
          <button className="min-h-11 px-3 text-link underline">Afficher</button>
        </form>
        <p>
          Crédits de paiement consommés du budget général, regroupés selon la nomenclature du PLF de{" "}
          {year.year}. Les programmes sans rattachement unique représentent{" "}
          {euros(ministries.unassigned / 100)} hors classement.
        </p>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b">
              <th className="py-2 text-left">Ministère</th>
              <th className="text-right">Dépenses constatées</th>
            </tr>
          </thead>
          <tbody>
            {ministries.rows.map(([name, total]) => (
              <tr key={name} className="border-b">
                <th scope="row" className="py-2 text-left font-normal">
                  <Link
                    className={link}
                    href={
                      BUDGET_PATH +
                      "/depenses-etat?" +
                      new URLSearchParams({ annee: String(year.year), ministere: name })
                    }
                  >
                    {name}
                  </Link>
                </th>
                <td className="text-right tabular-nums">{euros(total / 100)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <a className={link} href={year.source}>
          Comptes de l’État · fichier officiel
        </a>
      </section>
      <section id="villes" className="scroll-mt-24 space-y-3">
        <h2 className="font-display text-2xl font-bold">
          Frais de mission et de déplacement par grande ville
        </h2>
        <p>
          Budgets principaux des communes de 100 000 habitants ou plus, classés selon le montant
          inscrit au compte 65312 en {data.municipalFees.year}. Paris exerce aussi des compétences
          départementales.
        </p>
        <details>
          <summary className="min-h-11 cursor-pointer py-2 text-link underline">
            Consulter les {cityRows.length} villes
          </summary>
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className="text-left">Ville</th>
                <th className="text-right">Frais de mission et de déplacement des élus</th>
              </tr>
            </thead>
            <tbody>
              {cityRows.map((r) => (
                <tr key={r.code} className="border-b">
                  <th scope="row" className="py-2 text-left font-normal">
                    <Link className={link} href={purchasesHref(r.code, "frais")}>
                      {r.name}
                    </Link>
                  </th>
                  <td className="text-right tabular-nums">
                    {r.mission === null ? "Ligne absente" : euros(r.mission / 100)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>
      <section id="elus" className="scroll-mt-24 space-y-3">
        <h2 className="font-display text-2xl font-bold">Frais publiés par élu</h2>
        <p>
          Comparaison au sein d’un seul registre nominatif et de la période qu’il couvre. Certaines
          lignes regroupent plusieurs dates ou des frais répartis sur l’année.
        </p>
        {reg && (
          <>
            <form action="#elus" className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="annee" value={year.year} />
              <label className="min-w-0 max-w-full">
                Registre et période
                <select name="registre" defaultValue={reg.source} className={input}>
                  {registers.map((r) => (
                    <option key={r.source} value={r.source}>
                      {cities.find((c) => c.code === r.code)?.name} · {r.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Trier par
                <select
                  name="tri"
                  className={input}
                  defaultValue={
                    order === "notes" ? "notes" : order === "count" ? "nombre" : "montant"
                  }
                >
                  <option value="montant">Montant cumulé</option>
                  {hasNotes && <option value="notes">Nombre de lignes avec note de frais</option>}
                  <option value="nombre">Nombre de lignes publiées</option>
                </select>
              </label>
              <button className="min-h-11 px-3 text-link underline">Classer</button>
            </form>
            <p>
              {reg.title} · {cities.find((c) => c.code === reg.code)?.name}.{" "}
              <a className={link} href={reg.source}>
                Registre officiel
              </a>
            </p>
            <p className="text-sm text-muted-foreground">
              {hasNotes ? (
                <>
                  La colonne « Avec note de frais » compte les lignes dont le champ officiel « Note
                  de frais » contient un montant. Le total des déplacements inclut aussi le
                  transport et l’hébergement.
                </>
              ) : (
                reg.evidence?.description
              )}
            </p>
            {reg.evidence && (
              <a className={link} href={reg.evidence.url}>
                {reg.evidence.label}
              </a>
            )}
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="text-left">Élu</th>
                  <th className="text-right">Lignes publiées</th>
                  {hasNotes && <th className="text-right">Avec note de frais</th>}
                  <th className="text-right">Montant cumulé</th>
                </tr>
              </thead>
              <tbody>
                {leaders.map((p) => (
                  <tr key={p.name} className="border-b">
                    <th scope="row" className="py-2 text-left font-normal">
                      <Link
                        className={link}
                        href={
                          purchasesHref(reg.code, "frais") +
                          "&" +
                          new URLSearchParams({
                            elu: p.name,
                            registre: reg.source,
                            ...(order === "notes" ? { notes: "1" } : {}),
                          })
                        }
                      >
                        {p.name}
                      </Link>
                    </th>
                    <td className="text-right">{p.count}</td>
                    {hasNotes && <td className="text-right">{p.notes}</td>}
                    <td className="text-right tabular-nums">{euros(p.amount / 100)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        <p className="text-sm text-muted-foreground">
          Chaque montant est rattaché à l’élu nommé sur la ligne ou au titulaire du mandat auquel le
          document est entièrement consacré.
        </p>
        <MunicipalSource code="75056" />
        <MunicipalSource code="13055" />
      </section>
      <PublishedStatements />
    </>
  );
}
