import { BRAND_NAVY } from "@/config/brand";
import Link from "next/link";
import {
  ArrowUpRight,
  Building2,
  Landmark,
  ReceiptText,
  ChartNoAxesCombined,
  ListOrdered,
  SearchCheck,
  HandCoins,
  Files,
} from "lucide-react";
import { BUDGET_SECTIONS, BUDGET_PATH } from "@/config/budget-navigation";
import { ROUTES } from "@/config/routes";
import { getBudgetEdition, quarterLabel } from "@/lib/budget/edition";
import { formatBillions } from "@/app/comprendre/budget-et-dette/page-text";

export const metadata = { title: "Budget et dette", alternates: { canonical: BUDGET_PATH } };

const entries = [
  {
    section: BUDGET_SECTIONS[1],
    icon: Landmark,
    description: "Du budget voté aux montants dépensés, programme par programme.",
  },
  {
    section: BUDGET_SECTIONS[2],
    icon: Building2,
    description:
      "Les comptes de votre commune, de son intercommunalité, de votre département ou de votre région.",
  },
  {
    section: BUDGET_SECTIONS[3],
    icon: ReceiptText,
    description:
      "Rechercher les marchés d’une commune ou d’un ministère et consulter les registres de frais locaux.",
  },
  {
    section: BUDGET_SECTIONS[4],
    icon: ChartNoAxesCombined,
    description: "L’évolution de la dette et sa répartition entre administrations publiques.",
  },
  {
    section: BUDGET_SECTIONS[5],
    icon: ListOrdered,
    description:
      "Comparer les dépenses des ministères, les frais des villes et les bilans publiés par les élus.",
  },
  {
    section: BUDGET_SECTIONS[6],
    icon: HandCoins,
    description:
      "Quelles associations et entreprises bénéficient des subventions de l’État ? Retrouvez les montants et les décisions qui les documentent.",
  },
  {
    section: BUDGET_SECTIONS[7],
    icon: Files,
    description:
      "Consulter les budgets des opérateurs, les frais des conseils départementaux et régionaux et le suivi des collectes.",
  },
  {
    section: BUDGET_SECTIONS[8],
    icon: SearchCheck,
    description:
      "Examiner les dépenses critiquées par les juridictions financières, les délais de paiement persistants et les écarts au budget voté.",
  },
];

export default async function BudgetHub() {
  const { debt } = await getBudgetEdition();
  const latest = debt.quarters.at(-1)!;
  return (
    <>
      <header
        style={{ backgroundColor: BRAND_NAVY }}
        className="grid gap-6 rounded-2xl p-6 text-white sm:p-9 md:grid-cols-[3fr_2fr]"
      >
        <div>
          <h1 className="font-display text-4xl font-extrabold tracking-tight sm:text-5xl">
            Budget et dette
          </h1>
          <p className="mt-4 max-w-xl text-lg">
            Comment l’argent public est-il dépensé&nbsp;? Explorez les comptes de l’État et des
            collectivités, puis remontez aux documents publiés.
          </p>
        </div>
        <div className="border-white/30 md:border-l md:pl-8">
          <p className="text-sm">Dette publique · {quarterLabel(latest.period)}</p>
          <p className="mt-1 font-display text-4xl font-bold tabular-nums">
            {formatBillions(latest.amount)}
          </p>
          <p className="my-1">{latest.share.toLocaleString("fr-FR")} % du PIB</p>
          <a className="inline-flex min-h-11 items-center text-sm underline" href={debt.source}>
            Source Insee
          </a>
        </div>
      </header>
      <div className="grid gap-3 sm:grid-cols-2">
        {entries.map(({ section, icon: Icon, description }) => (
          <Link
            key={section.path}
            href={section.path}
            className="group rounded-xl border bg-card p-5 hover:border-primary"
          >
            <div className="flex items-center gap-3">
              <Icon className="size-5 text-primary" aria-hidden="true" />
              <h2 className="flex-1 font-display text-xl font-bold">{section.label}</h2>
              <ArrowUpRight aria-hidden="true" className="size-4" />
            </div>
            <p className="mt-2 text-sm text-muted-foreground">{description}</p>
          </Link>
        ))}
      </div>
      <form action={BUDGET_SECTIONS[3].path} className="rounded-xl border bg-card p-5">
        <label htmlFor="budget-register" className="block font-display text-xl font-bold">
          Rechercher dans les frais de mandat publiés
        </label>
        <input type="hidden" name="vue" value="frais" />
        <div className="mt-3 flex gap-2">
          <input
            id="budget-register"
            name="q"
            type="search"
            placeholder="Nom d’élu, déplacement, congrès…"
            className="min-h-11 min-w-0 flex-1 rounded-md border bg-background px-3"
          />
          <button className="rounded-md bg-primary px-4 font-bold text-primary-foreground">
            Rechercher
          </button>
        </div>
      </form>
      <Link
        href={ROUTES.budgetEtDette + "#votes"}
        className="inline-flex min-h-11 items-center font-semibold text-link underline"
      >
        Comment vos parlementaires ont-ils voté le budget&nbsp;?
      </Link>
    </>
  );
}
