import {
  PUBLIC_DEBT,
  PUBLIC_DEBT_COMPONENTS,
  PUBLIC_DEBT_RATIO,
} from "@/config/finances-publiques";
import { BUDGET_SECTIONS } from "@/config/budget-navigation";
import { formatBillions } from "@/app/comprendre/budget-et-dette/page-text";

export const metadata = {
  title: "Dette publique",
  alternates: { canonical: BUDGET_SECTIONS[4].path },
};
// One release vintage throughout: Insee can revise earlier quarters in subsequent releases.
const series = [
  ["2ᵉ trimestre 2025", 3417.2, 115.2],
  ["3ᵉ trimestre 2025", 3484.1, 117.0],
  ["4ᵉ trimestre 2025", 3460.1, 115.7],
  ["1ᵉʳ trimestre 2026", 3535.9, 117.5],
  ["2ᵉ trimestre 2026", 3595.5, 119.0],
] as const;
const seriesSource = "https://www.insee.fr/fr/statistiques/9053525";

export default function DebtPage() {
  return (
    <>
      <header>
        <h1 className="font-display text-3xl font-bold sm:text-4xl">Dette publique</h1>
        <p className="mt-2 text-muted-foreground">
          Dette des administrations publiques au sens de Maastricht, mesurée en fin de trimestre.
        </p>
      </header>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border bg-card p-5">
          <h2 className="font-display text-2xl font-bold">Évolution trimestrielle</h2>
          <table className="my-4 w-full text-sm tabular-nums">
            <caption className="sr-only">
              Dette en milliards d’euros et en pourcentage du PIB
            </caption>
            <thead>
              <tr className="border-b">
                <th scope="col" className="py-2 text-left">
                  Trimestre
                </th>
                <th scope="col" className="text-right">
                  Md€
                </th>
                <th scope="col" className="text-right">
                  % du PIB
                </th>
              </tr>
            </thead>
            <tbody>
              {series.map(([date, amount, share]) => (
                <tr key={date} className="border-b">
                  <th scope="row" className="py-3 text-left font-normal">
                    {date}
                  </th>
                  <td className="text-right">{amount.toLocaleString("fr-FR")}</td>
                  <td className="text-right">
                    {share.toLocaleString("fr-FR", { minimumFractionDigits: 1 })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <a className="text-link underline" href={seriesSource}>
            Série de l’Insee de septembre 2026
          </a>
        </section>
        <section className="rounded-xl border bg-card p-5">
          <h2 className="font-display text-2xl font-bold">Qui porte cette dette&nbsp;?</h2>
          <p className="my-2">
            {PUBLIC_DEBT.period}, {PUBLIC_DEBT.value}, soit {PUBLIC_DEBT_RATIO.value} du PIB.
          </p>
          <dl>
            {PUBLIC_DEBT_COMPONENTS.map((c) => (
              <div key={c.id} className="flex justify-between gap-2 border-b py-3">
                <dt>{c.label}</dt>
                <dd className="whitespace-nowrap font-bold tabular-nums">
                  {formatBillions(c.amount)}
                </dd>
              </div>
            ))}
          </dl>
          <a
            className="inline-flex min-h-11 items-center text-link underline"
            href={PUBLIC_DEBT.source.url}
          >
            Répartition publiée par l’Insee
          </a>
        </section>
      </div>
    </>
  );
}
