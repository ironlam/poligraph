import { CourtDirectory, type DirectoryParams } from "@/components/budget/CourtDirectory";
import Link from "next/link";
import { listingRobotsMetadata } from "@/lib/seo/listing-robots";
import { getBudgetEdition } from "@/lib/budget/edition";
import { BUDGET_PATH } from "@/config/budget-navigation";
import { matchesBudgetQuery } from "@/lib/budget/explorer";

const path = BUDGET_PATH + "/points-de-vigilance";
const court = "https://www.ccomptes.fr";
const link = "text-link underline underline-offset-2";
const heading = "font-display text-2xl font-bold";
const fmt = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
type Props = { searchParams: Promise<DirectoryParams & { q?: string; annee?: string }> };

export async function generateMetadata({ searchParams }: Props) {
  return {
    title: "Points de vigilance sur les dépenses publiques",
    alternates: { canonical: path },
    ...listingRobotsMetadata(Object.keys(await searchParams).length > 0),
  };
}
const cases = [
  {
    label: "État · Police nationale",
    date: "28 août 2026",
    title: "Scribe, un logiciel abandonné après six ans",
    value: "30,21 M€",
    measure: "de préjudice estimé par la chambre du contentieux",
    finding:
      "Le logiciel devait permettre aux enquêteurs de rédiger leurs procédures. La Cour relève que les besoins sont restés mal définis et que le contrôle du prestataire a fait défaut. Le projet a été abandonné à l’automne 2021.",
    scope:
      "L’arrêt de première instance inclut 14,48 M€ dépensés de 2016 à 2021 et 15,73 M€ de coûts supportés ou attendus de 2022 à 2029. Une partie du préjudice est donc future. L’audit publié en 2022 chiffrait les dépenses sur un périmètre plus étroit.",
    sources: [
      [
        "Arrêt, § 131",
        "/sites/default/files/2026-08/20260828-S2026-0975-arret-Projet-Scribe.pdf#page=22",
      ],
      ["Audit de 2022", "/fr/publications/le-programme-scribe"],
    ],
  },
  {
    label: "Département · Somme",
    date: "6 novembre 2023",
    title: "Des frais de mission remboursés sans justificatif",
    value: "Une centaine",
    measure: "de remboursements sans justificatif dans l’échantillon contrôlé",
    finding:
      "La chambre régionale relève que ces remboursements, courants en 2019, subsistaient en 2021 et 2022. Elle cite aussi des attestations rédigées par les élus eux-mêmes ou des captures d’agenda alors que les règles internes demandaient une convocation.",
    scope:
      "Le contrôle interne s’était renforcé et davantage de demandes étaient rejetées. Le président a annoncé la mise en œuvre des recommandations. Le constat porte sur la période contrôlée et la chambre ne chiffre pas ici une perte totale.",
    sources: [
      ["Rapport, § 1.2.1", "/sites/default/files/2023-11/HFR2023-068.pdf#page=11"],
      ["Réponse du département", "/sites/default/files/2023-11/HFR2023-068R.pdf"],
    ],
  },
  {
    label: "Commune · Nancy",
    date: "3 décembre 2026",
    title: "Des projets subventionnés sans budget de référence",
    value: "115 000 €/an",
    measure: "d’aides spécifiques aux projets des MJC, en moyenne",
    finding:
      "Pour la plupart de ces projets, la convention et la délibération précisaient insuffisamment le coût total et les dépenses éligibles. La chambre explique que la ville ne pouvait donc pas vérifier si sa contribution dépassait le coût de l’opération.",
    scope:
      "Le montant décrit l’enveloppe examinée. La chambre n’établit pas que cette somme a été indûment versée. En réponse, la ville s’est engagée à distinguer plus clairement les activités récurrentes et les projets financés à part.",
    sources: [
      [
        "Rapport, § 2.1.2 et réponse de la ville",
        "/sites/default/files/2026-11/GER202652.pdf#page=29",
      ],
    ],
  },
];
function record(year: number, siret: string) {
  return (
    "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/delai-paiement-moyen-collectivites-" +
    year +
    "/records?" +
    new URLSearchParams({
      where: "code_insee=" + siret + ' and type_bc="BP" and type_budget_collectivite="Commune"',
      limit: "1",
    })
  );
}
export default async function Vigilance({ searchParams }: Props) {
  const [data, params] = await Promise.all([getBudgetEdition(), searchParams]);
  const d = data.paymentDelays;
  const query = typeof params.q === "string" ? params.q : "";
  const rows = d.rows.filter((r) => matchesBudgetQuery(query, r.name, r.department, r.siret));
  const edition = data.years.find((e) => String(e.year) === params.annee) ?? data.years.at(-1)!;
  const ranked = edition.programmes
    .map((p) => ({ ...p, delta: p.spent - p.initial }))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.code.localeCompare(b.code))
    .slice(0, 5);
  return (
    <>
      <header className="max-w-3xl">
        <h1 className="font-display text-3xl font-bold sm:text-4xl">Points de vigilance</h1>
        <p className="mt-3 text-lg">
          Quels organismes ont été contrôlés, quels montants ont été établis et quelles décisions
          concernent directement un élu ? Retrouvez les pièces et le stade de chaque dossier.
        </p>
      </header>
      <nav
        aria-label="Explorer les points de vigilance"
        className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-bold"
      >
        {[
          ["Registre des contrôles", "#registre"],
          ["Délais de paiement", "#delais"],
          ["Écarts au budget voté", "#ecarts"],
        ].map(([label, href]) => (
          <a key={href} href={href} className={link}>
            {label}
          </a>
        ))}
      </nav>
      <CourtDirectory params={params} />
      <details id="controles" className="scroll-mt-24 rounded-xl border p-4">
        <summary className="cursor-pointer font-semibold">
          Trois contrôles expliqués en détail
        </summary>
        <div className="grid gap-4 lg:grid-cols-3">
          {cases.map((c) => (
            <article
              key={c.title}
              className="flex flex-col items-start gap-3 rounded-xl border bg-card p-5"
            >
              <p className="text-sm text-muted-foreground">
                {c.label} · {c.date}
              </p>
              <h3 className="font-display text-xl font-bold">{c.title}</h3>
              <div className="border-l-2 border-primary pl-3">
                <strong className="block text-2xl tabular-nums">{c.value}</strong>
                <span className="text-sm">{c.measure}</span>
              </div>
              <p>{c.finding}</p>
              <details className="text-sm">
                <summary className="cursor-pointer font-semibold">Périmètre et suites</summary>
                <p className="mt-2">{c.scope}</p>
              </details>
              <div className="mt-auto flex flex-wrap gap-x-4 gap-y-1 text-sm">
                {c.sources.map(([label, href]) => (
                  <a className={link} href={court + href} key={href}>
                    {label}
                  </a>
                ))}
              </div>
            </article>
          ))}
        </div>
      </details>
      <section id="delais" className="scroll-mt-24 space-y-3">
        <h2 className={heading}>
          Quelles communes mettent durablement plus de temps à payer&nbsp;?
        </h2>
        <p>
          Pour{" "}
          <strong>
            {d.rows.length} budgets communaux sur {fmt.format(d.matched)}
          </strong>{" "}
          présents dans les deux fichiers de la DGFiP, le délai moyen a dépassé 60 jours en{" "}
          {d.year - 1} puis en {d.year}. Ce seuil de lecture correspond au double du délai
          réglementaire de 30 jours applicable aux collectivités.
        </p>
        <p className="text-muted-foreground">
          La moyenne annuelle englobe le traitement par l’ordonnateur et le comptable. Le fichier ne
          donne ni le nombre de factures, ni leur montant, ni la cause du délai. Les budgets
          principaux sont rapprochés par SIRET.
        </p>
        <div className="flex flex-wrap gap-4 text-sm">
          <a className={link} href={d.previousSource}>
            Fichier DGFiP {d.year - 1}
          </a>
          <a className={link} href={d.source}>
            Fichier DGFiP {d.year} et dictionnaire
          </a>
        </div>
        <form action={path + "#delais"} className="flex max-w-lg flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 text-sm font-semibold">
            Filtrer les {d.rows.length} budgets signalés
            <input
              type="search"
              name="q"
              defaultValue={query}
              placeholder="Commune, département, SIRET…"
              className="mt-1 block min-h-11 w-full rounded-md border bg-background px-3"
            />
          </label>
          {params.annee && <input type="hidden" name="annee" value={edition.year} />}
          <button className="min-h-11 rounded-md border px-4 font-bold">Filtrer</button>
        </form>
        {rows.length ? (
          <details open={query ? true : undefined} className="rounded-xl border bg-card p-4">
            <summary className="cursor-pointer font-semibold">
              Voir les {rows.length} budgets de la sélection
            </summary>
            <table className="mt-3 w-full text-sm">
              <caption className="pb-2 text-left">
                Délai moyen en jours, par ordre décroissant en {d.year}. Chaque valeur ouvre son
                écriture source.
              </caption>
              <thead>
                <tr className="border-b">
                  <th className="text-left">Budget principal</th>
                  <th className="text-right">{d.year - 1}</th>
                  <th className="text-right">{d.year}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.siret} className="border-b">
                    <th scope="row" className="py-2 text-left">
                      {r.name}
                      <span className="block text-xs font-normal text-muted-foreground">
                        {r.department} · {r.siret}
                      </span>
                    </th>
                    {[
                      [d.year - 1, r.before],
                      [d.year, r.after],
                    ].map(([year, days]) => (
                      <td className="pl-2 text-right tabular-nums" key={year}>
                        <a
                          className={link}
                          href={record(year!, r.siret)}
                          aria-label={
                            r.name +
                            " en " +
                            year +
                            " : " +
                            fmt.format(days!) +
                            " jours, source DGFiP"
                          }
                        >
                          {fmt.format(days!)}
                        </a>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        ) : (
          <p>Aucun budget signalé ne correspond à cette recherche.</p>
        )}
      </section>
      <section id="ecarts" className="scroll-mt-24 space-y-3">
        <h2 className={heading}>Où l’exécution s’éloigne-t-elle le plus du vote initial&nbsp;?</h2>
        <p>
          Les cinq plus grands écarts en valeur absolue entre crédits de paiement votés en loi de
          finances initiale et dépenses constatées, par programme du budget général. Les crédits
          ouverts intègrent les mouvements intervenus en cours d’année.
        </p>
        <nav aria-label="Exercice budgétaire" className="flex gap-4">
          {data.years.map((y) => (
            <Link
              className={link + " aria-[current=true]:font-bold"}
              aria-current={edition.year === y.year}
              key={y.year}
              href={
                path +
                "?" +
                new URLSearchParams({ annee: String(y.year), ...(query && { q: query }) }) +
                "#ecarts"
              }
            >
              {y.year}
            </Link>
          ))}
        </nav>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="pb-2 text-left">
              Exercice {edition.year} · millions d’euros, arrondis
            </caption>
            <thead>
              <tr className="border-b">
                {["Programme", "Voté", "Ouvert", "Dépensé", "Écart au vote"].map((t, i) => (
                  <th className={i ? "pl-3 text-right" : "text-left"} key={t}>
                    {t}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ranked.map((p) => (
                <tr key={p.code} className="border-b">
                  <th className="py-2 text-left font-normal">
                    <Link
                      className={link}
                      href={BUDGET_PATH + "/depenses-etat?annee=" + edition.year + "&q=" + p.code}
                    >
                      {p.code} · {p.name}
                    </Link>
                  </th>
                  {[p.initial, p.open, p.spent, p.delta].map((v, i) => (
                    <td key={i} className="whitespace-nowrap pl-3 text-right tabular-nums">
                      {i === 3 && v > 0 ? "+" : ""}
                      {fmt.format(Math.round(v / 1e8))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <a className={link} href={edition.source}>
          Annexe officielle des comptes de l’État · {edition.year}
        </a>
        {edition.year === 2025 && (
          <aside className="rounded-xl border bg-card p-4">
            <h3 className="font-bold">
              Pourquoi le programme Transports dépasse-t-il le vote initial&nbsp;?
            </h3>
            <p className="my-2">
              En 2025, le programme 203 a dépensé 8,28 Md€ pour 4,43 Md€ votés initialement, sur
              8,74 Md€ ouverts. La Cour relève notamment 3,7 Md€ de fonds de concours en crédits de
              paiement. Elle demande de mieux expliquer les écarts entre prévision et exécution de
              ces contributions.
            </p>
            <a
              className={link}
              href={
                court +
                "/sites/default/files/2026-04/NEB-2026-Ecologie-developpement-mobilite-durables.pdf#page=70"
              }
            >
              Analyse de la Cour des comptes, programme 203
            </a>
          </aside>
        )}
      </section>
    </>
  );
}
