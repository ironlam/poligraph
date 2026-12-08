import Link from "next/link";
import { BUDGET_PATH } from "@/config/budget-navigation";
import { getBudgetEdition } from "@/lib/budget/edition";
import { dateLabel, euros, matchesBudgetQuery } from "@/lib/budget/explorer";
import { listingRobotsMetadata } from "@/lib/seo/listing-robots";

const path = BUDGET_PATH + "/organismes-et-rapports";
const workflow = "https://github.com/ironlam/poligraph/actions/workflows/budget-data.yml";
const link = "text-link underline";
type Props = { searchParams: Promise<{ q?: string; territoire?: string }> };

export async function generateMetadata({ searchParams }: Props) {
  return {
    title: "Organismes publics, frais des élus et rapports",
    alternates: { canonical: path },
    ...listingRobotsMetadata(Object.keys(await searchParams).length > 0),
  };
}

export default async function Institutions({ searchParams }: Props) {
  const [data, params] = await Promise.all([getBudgetEdition(), searchParams]);
  const { intermunicipal, departments, regions, operators } = data.funding;
  const query = typeof params.q === "string" ? params.q.trim() : "";
  const territory = typeof params.territoire === "string" ? params.territoire.trim() : "";
  const exercise = data.years.at(-1)!;
  const institutions = exercise.programmes.filter((p) => p.mission === "Pouvoirs publics");
  const matches = operators.rows.filter((r) => matchesBudgetQuery(query, r.name));
  return (
    <>
      <header>
        <h1 className="font-display text-3xl font-bold sm:text-4xl">
          Organismes publics et frais des élus
        </h1>
        <p className="mt-3 max-w-3xl text-lg">
          Retrouvez les frais inscrits dans les comptes d’une collectivité, le budget prévu pour un
          opérateur de l’État et les rapports de collecte.
        </p>
      </header>
      <nav
        aria-label="Accès par institution"
        className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-bold"
      >
        {[
          ["État et ministères", "/depenses-etat"],
          ["Pouvoirs publics", "/organismes-et-rapports#pouvoirs-publics"],
          ["Communes", "/classements#villes"],
          ["Élus locaux et intercommunaux", "/classements#elus"],
          ["Intercommunalités, départements et régions", "/organismes-et-rapports#conseils"],
          ["Députés, sénateurs et eurodéputés", "/classements#bilans-parlementaires"],
          ["Opérateurs de l’État", "/organismes-et-rapports#operateurs"],
          ["Rapports de collecte", "/organismes-et-rapports#rapports"],
        ].map(([label, here]) => (
          <Link key={here} className={link} href={BUDGET_PATH + here}>
            {label}
          </Link>
        ))}
      </nav>
      <section className="space-y-3 scroll-mt-24" id="conseils">
        <h2 className="font-display text-2xl font-bold">
          Frais de mission et de déplacement des élus
        </h2>
        <p>
          La DGFiP publie les dépenses nettes du compte 65312 des budgets principaux définitifs en
          M57. Le montant porte sur l’ensemble du conseil. Les comptes individuels et le nombre de
          justificatifs ne figurent pas dans cette balance.
        </p>
        <form action={path + "#conseils"} className="flex max-w-xl flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 text-sm font-semibold">
            Rechercher une collectivité par nom ou SIREN
            <input
              type="search"
              name="territoire"
              defaultValue={territory}
              className="mt-1 block min-h-11 w-full rounded-md border bg-background px-3"
              placeholder="Alsace, Montpellier, 240200477…"
            />
          </label>
          <button className="min-h-11 rounded-md border px-4 font-bold">Filtrer</button>
        </form>
        {[
          { ledger: intermunicipal, label: "Intercommunalités à fiscalité propre" },
          { ledger: departments, label: "Départements" },
          { ledger: regions, label: "Régions" },
        ].map(({ ledger, label }) => {
          const filtered = ledger.rows.filter((r) =>
            matchesBudgetQuery(territory, r.name, r.siren)
          );
          return (
            <details
              open={territory ? true : undefined}
              className="rounded-xl border bg-card p-4"
              key={label}
            >
              <summary className="cursor-pointer font-semibold">
                {label} · {ledger.year} · {territory ? filtered.length + " sur " : ""}
                {ledger.rows.length} budgets renseignés
              </summary>
              <table className="my-4 w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="py-2 text-left">Budget principal et écriture source</th>
                    <th className="text-right">Frais comptabilisés</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r) => (
                    <tr key={r.siren} className="border-b">
                      <th scope="row" className="py-2 text-left font-normal">
                        <a className={link} href={r.source}>
                          {r.name}
                        </a>
                      </th>
                      <td className="text-right tabular-nums">{euros(r.amount / 100)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <a className={link} href={ledger.source}>
                Balance complète · DGFiP
              </a>
            </details>
          );
        })}
      </section>
      <section id="pouvoirs-publics" className="space-y-3 scroll-mt-24">
        <h2 className="font-display text-2xl font-bold">
          Dotations des pouvoirs publics · {exercise.year}
        </h2>
        <p>
          Les comptes de l’État indiquent les crédits de paiement consommés pour chaque dotation.
          Pour les deux chambres, les bilans de frais publiés par certains parlementaires sont
          consultables séparément.
        </p>
        <ul className="divide-y rounded-xl border bg-card px-4">
          {institutions.map((p) => (
            <li className="flex justify-between gap-3 py-2" key={p.code}>
              <span>{p.name}</span>
              <strong className="text-right tabular-nums">{euros(p.spent / 100)}</strong>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-4">
          <a className={link} href={exercise.source}>
            Source des dotations · comptes de l’État
          </a>
          <Link className={link} href={BUDGET_PATH + "/classements#bilans-parlementaires"}>
            Bilans individuels des parlementaires
          </Link>
        </div>
      </section>
      <section id="operateurs" className="space-y-3 scroll-mt-24">
        <h2 className="font-display text-2xl font-bold">
          Budget initial des opérateurs de l’État · {operators.year}
        </h2>
        <p>
          Le compte de résultat prévisionnel indique les charges de chaque opérateur et la
          subvention prévue de l’État. Certaines lignes regroupent plusieurs établissements, comme
          les universités. Le nombre d’organismes est indiqué pour chacune.
        </p>
        <a className={link} href={operators.source}>
          Direction du Budget · compte de résultat des opérateurs, PLF 2027
        </a>
        <form action={path + "#operateurs"} className="flex max-w-xl flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 text-sm font-semibold">
            Rechercher un organisme ou une catégorie
            <input
              name="q"
              type="search"
              defaultValue={query}
              className="mt-1 block min-h-11 w-full rounded-md border bg-background px-3"
              placeholder="CNRS, universités, agences de l’eau…"
            />
          </label>
          <button className="min-h-11 rounded-md bg-primary px-4 font-bold text-primary-foreground">
            Rechercher
          </button>
        </form>
        <p className="text-sm">
          {matches.length} {matches.length === 1 ? "ligne correspond" : "lignes correspondent"} à la
          sélection.
        </p>
        {[false, true].map((group) => {
          const subset = matches.filter((r) => r.count > 1 === group);
          return (
            subset.length > 0 && (
              <details
                key={String(group)}
                open={query ? true : undefined}
                className="rounded-xl border bg-card p-4"
              >
                <summary className="cursor-pointer font-semibold">
                  {group ? "Catégories regroupées" : "Organismes nommés"} · {subset.length}
                </summary>
                <table className="mt-3 w-full table-fixed text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="w-1/2 py-2 text-left">Organisme et source</th>
                      <th className="text-right">Charges prévues</th>
                      <th className="text-right">Subvention de l’État</th>
                    </tr>
                  </thead>
                  <tbody>
                    {subset.map((r) => (
                      <tr key={r.name} className="border-b">
                        <th scope="row" className="py-2 pr-1 text-left font-normal">
                          <a href={r.source} className={link}>
                            {r.name}
                          </a>
                          {group && (
                            <span className="block text-muted-foreground">
                              {r.count} organismes
                            </span>
                          )}
                        </th>
                        <td className="text-right tabular-nums">{euros(r.charges / 100)}</td>
                        <td className="text-right tabular-nums">{euros(r.state / 100)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            )
          );
        })}
      </section>
      <section className="space-y-3 rounded-xl border bg-card p-5 scroll-mt-24" id="rapports">
        <h2 className="font-display text-2xl font-bold">Rapports de collecte</h2>
        <p>
          Édition des données au {dateLabel(data.asOf)}. La collecte vérifie les sources structurées
          chaque lundi. Chaque exécution réussie produit un rapport téléchargeable avec les
          exercices, le nombre de lignes exploitables et les variations de couverture depuis la
          publication précédente.
        </p>
        <p>
          Les annexes budgétaires et le classeur du ministère de la Culture sont suivis par
          millésime. Les nouvelles éditions font l’objet d’une vérification de leur structure. Les
          archives municipales et les bilans parlementaires sont vérifiés sur pièce.
        </p>
        <a
          className="mr-4 text-link underline"
          href="https://github.com/ironlam/poligraph/tree/budget-data-v1/rapports"
        >
          Archives publiques des rapports datés
        </a>
        <a className={link} href={workflow}>
          Historique des collectes et rapports GitHub Actions
        </a>
      </section>
    </>
  );
}
