import Link from "next/link";
import { BUDGET_SECTIONS } from "@/config/budget-navigation";
import { TerritoireSearch } from "@/components/territoires/TerritoireSearch";
import {
  territoireCommuneBudgetPath,
  territoireIntercommunaliteBudgetPath,
} from "@/lib/territoires/paths";
import { cities, cityLabel, purchasesHref } from "@/lib/budget/explorer";

export const metadata = {
  title: "Budgets locaux",
  alternates: { canonical: BUDGET_SECTIONS[2].path },
};
export default function LocalBudgets() {
  return (
    <>
      <header>
        <h1 className="font-display text-3xl font-bold sm:text-4xl">Budgets locaux</h1>
        <p className="mt-2 text-muted-foreground">
          Retrouvez les dépenses, l’épargne et la dette de votre collectivité dans ses comptes
          annuels.
        </p>
      </header>
      <div className="max-w-2xl">
        <TerritoireSearch tone="clair" />
      </div>
      <section>
        <h2 className="font-display text-2xl font-bold">Des comptes aux marchés publics</h2>
        <p className="mt-1 text-muted-foreground">
          Recherchez un acheteur dans le registre national ou accédez directement aux comptes des
          communes de 100 000 habitants ou plus et des autres collectivités suivies ci-dessous.
        </p>
        <Link
          className="inline-flex min-h-11 items-center text-link underline"
          href={BUDGET_SECTIONS[3].path}
        >
          Rechercher les marchés d’une commune ou d’un ministère
        </Link>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {cities.map((c) => (
            <li key={c.code} className="rounded-xl border bg-card px-4 pt-3">
              <h3 className="font-display text-lg font-bold">{cityLabel(c)}</h3>
              <div className="flex flex-wrap gap-x-5 text-sm font-semibold text-link underline">
                <Link
                  className="inline-flex min-h-11 items-center"
                  href={
                    c.code.length === 9
                      ? territoireIntercommunaliteBudgetPath(c.code, c.name)
                      : territoireCommuneBudgetPath(c.code, c.name)
                  }
                >
                  Comptes annuels
                </Link>
                <Link className="inline-flex min-h-11 items-center" href={purchasesHref(c.code)}>
                  Marchés
                </Link>
                <Link
                  className="inline-flex min-h-11 items-center"
                  href={purchasesHref(c.code, "frais")}
                >
                  Frais d’élus
                </Link>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
