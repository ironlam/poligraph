import { getBudgetEdition } from "@/lib/budget/edition";
import { listingRobotsMetadata } from "@/lib/seo/listing-robots";
import { euros, matchesBudgetQuery } from "@/lib/budget/explorer";
import { BUDGET_SECTIONS } from "@/config/budget-navigation";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  return {
    ...listingRobotsMetadata(Object.keys(await searchParams).length > 0),
    title: "Dépenses de l’État par programme",
    alternates: { canonical: BUDGET_SECTIONS[1].path },
  };
}
const input = "mt-1 block min-h-11 min-w-0 w-full rounded-md border bg-background px-3 text-base";
const columns = [
  ["initial", "Budget initial"],
  ["open", "Crédits ouverts"],
  ["spent", "Dépenses constatées"],
] as const;

export default async function StateBudget({
  searchParams,
}: {
  searchParams: Promise<{ annee?: string; ministere?: string; q?: string }>;
}) {
  const [params, data] = await Promise.all([searchParams, getBudgetEdition()]);
  const years = [...data.years].sort((a, b) => b.year - a.year);
  const edition = years.find((y) => String(y.year) === params.annee) ?? years[0]!;
  const ministries = [...new Set(edition.programmes.flatMap((p) => p.ministries))].sort((a, b) =>
    a.localeCompare(b, "fr")
  );
  const query = typeof params.q === "string" ? params.q : "";
  const ministry =
    typeof params.ministere === "string" &&
    (params.ministere === "inconnu" || ministries.includes(params.ministere))
      ? params.ministere
      : "";
  const lines = edition.programmes
    .filter(
      (p) =>
        (!ministry ||
          (ministry === "inconnu" ? !p.ministries.length : p.ministries.includes(ministry))) &&
        matchesBudgetQuery(query, p.code, p.name, p.mission, ...p.ministries)
    )
    .sort((a, b) => b.spent - a.spent);
  return (
    <>
      <header>
        <h1 className="font-display text-3xl font-bold sm:text-4xl">Dépenses de l’État</h1>
        <p className="mt-2 text-muted-foreground">
          Crédits de paiement du budget général, par mission et programme. Les budgets annexes et
          les comptes spéciaux ont leur propre comptabilité.
        </p>
      </header>
      <form className="grid items-end gap-3 rounded-xl border bg-card p-4 lg:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)_auto]">
        <label className="min-w-0">
          Exercice
          <select className={input} name="annee" defaultValue={edition.year}>
            {years.map((y) => (
              <option key={y.year}>{y.year}</option>
            ))}
          </select>
        </label>
        <label className="min-w-0">
          Ministère du PLF
          <select className={input} name="ministere" defaultValue={ministry}>
            <option value="">Tous les ministères</option>
            {ministries.map((m) => (
              <option key={m}>{m}</option>
            ))}
            <option value="inconnu">Rattachement non renseigné</option>
          </select>
        </label>
        <label className="min-w-0">
          Mission ou programme
          <input
            className={input}
            type="search"
            name="q"
            defaultValue={query}
            placeholder="Recherche, culture, 150…"
          />
        </label>
        <button className="min-h-11 rounded-md bg-primary px-4 font-bold text-primary-foreground">
          Afficher
        </button>
      </form>
      <h2 className="font-display text-xl font-bold">
        {lines.length} programme{lines.length > 1 ? "s" : ""} pour {edition.year}
      </h2>
      {lines.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-3">
          {columns.map(([key, label]) => (
            <div key={key} className="rounded-xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">{label} · sélection</p>
              <p className="mt-1 font-display text-xl font-bold tabular-nums">
                {euros(lines.reduce((sum, p) => sum + p[key], 0) / 100)}
              </p>
            </div>
          ))}
        </div>
      )}
      <div className="divide-y border-y">
        {lines.map((p) => (
          <details key={p.code} className="py-1">
            <summary className="min-h-11 cursor-pointer py-2 font-semibold">
              {p.name} <span className="text-sm font-normal text-muted-foreground">· {p.code}</span>{" "}
              <span className="mt-1 block text-sm text-primary sm:float-right">
                {euros(p.spent / 100)}
              </span>
            </summary>
            <div className="space-y-2 pb-4 text-sm">
              <p>
                {p.mission} · {p.ministries.join(", ") || "Rattachement ministériel non renseigné"}
              </p>
              <dl className="flex flex-wrap gap-5">
                {columns.map(([key, label]) => (
                  <div key={key}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd>{euros(p[key] / 100)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </details>
        ))}
      </div>
      <p className="text-sm">
        Les crédits ouverts tiennent compte des modifications intervenues en cours d’année. Le
        rattachement ministériel reprend la nomenclature du projet de loi de finances de l’exercice.{" "}
        <a className="text-link underline" href={edition.source}>
          Télécharger les comptes (CSV)
        </a>{" "}
        ·{" "}
        <a className="text-link underline" href={edition.nomenclature}>
          Consulter la nomenclature
        </a>
      </p>
    </>
  );
}
