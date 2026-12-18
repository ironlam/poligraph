import { getBudgetEdition, quarterLabel } from "@/lib/budget/edition";
import { BUDGET_SECTIONS } from "@/config/budget-navigation";
import { formatBillions } from "@/app/comprendre/budget-et-dette/page-text";

export const metadata = {
  title: "Dette publique",
  alternates: { canonical: BUDGET_SECTIONS[4].path },
};
const sectors = [
  ["state", "État"],
  ["local", "Collectivités locales"],
  ["social", "Sécurité sociale"],
  ["agencies", "Organismes divers d’administration centrale"],
] as const;
export default async function DebtPage() {
  const { debt } = await getBudgetEdition();
  const latest = debt.quarters.at(-1)!;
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
              {debt.quarters.map(({ period, amount, share }) => (
                <tr key={period} className="border-b">
                  <th scope="row" className="py-3 text-left font-normal">
                    {quarterLabel(period)}
                  </th>
                  <td className="text-right">{amount.toLocaleString("fr-FR")}</td>
                  <td className="text-right">
                    {share.toLocaleString("fr-FR", { minimumFractionDigits: 1 })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <a className="text-link underline" href={debt.source}>
            Série trimestrielle de l’Insee
          </a>
        </section>
        <section className="rounded-xl border bg-card p-5">
          <h2 className="font-display text-2xl font-bold">Qui porte cette dette&nbsp;?</h2>
          <p className="my-2">
            {quarterLabel(latest.period)} · {formatBillions(latest.amount)}, soit{" "}
            {latest.share.toLocaleString("fr-FR")} % du PIB.
          </p>
          <dl>
            {sectors.map(([key, label]) => (
              <div key={key} className="flex justify-between gap-2 border-b py-3">
                <dt>{label}</dt>
                <dd className="whitespace-nowrap font-bold tabular-nums">
                  {formatBillions(latest[key])}
                </dd>
              </div>
            ))}
          </dl>
          <a className="inline-flex min-h-11 items-center text-link underline" href={debt.source}>
            Répartition publiée par l’Insee
          </a>
        </section>
      </div>
    </>
  );
}
