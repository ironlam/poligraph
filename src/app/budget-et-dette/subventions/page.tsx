import Link from "next/link";
import { BUDGET_PATH } from "@/config/budget-navigation";
import { getBudgetEdition } from "@/lib/budget/edition";
import { dateLabel, euros } from "@/lib/budget/explorer";
import { listingRobotsMetadata } from "@/lib/seo/listing-robots";

const path = BUDGET_PATH + "/subventions";
const sections = {
  associations: {
    label: "Associations",
    heading: "Associations aidées par l’État",
    measure: "Montant recensé",
    description:
      "L’annexe au projet de loi de finances 2025 recense le soutien de l’État aux associations pour 2023. Les lignes des différents programmes sont réunies par numéro SIREN, y compris lorsqu’une association possède plusieurs établissements. Un bénéficiaire peut gérer des fonds destinés à des tiers, comme les caisses de règlement des avocats pour l’aide juridictionnelle.",
    publisher:
      "Direction du Budget · Annexe « Effort financier de l’État en faveur des associations »",
  },
  entreprises: {
    label: "Entreprises · de minimis",
    heading: "Subventions directes de minimis aux entreprises",
    measure: "Montant octroyé (ESB)",
    description:
      "Le registre recense les aides de faible montant. Ce tableau retient les subventions directes octroyées en France par les ministères, préfectures et services de l’État identifiés. Le montant publié est l’équivalent-subvention brut à la date d’octroi. Le registre ne renseigne pas la date de paiement.",
    publisher: "Ministère de l’Économie · Registre public des aides de minimis",
  },
  presse: {
    label: "Entreprises · presse",
    heading: "Aides à la presse versées aux sociétés éditrices",
    measure: "Montant versé",
    description:
      "Le ministère de la Culture détaille les versements titre par titre. Le classement réunit les titres d’une même société éditrice et déduit l’aide à la distribution, reversée au distributeur. Dans le classeur source, ouvrez la feuille « Versement 2025 » et filtrez la colonne SIREN.",
    publisher: "Ministère de la Culture · Tableaux des aides à la presse",
  },
} as const;
type Props = { searchParams: Promise<{ vue?: string; annee?: string }> };

export async function generateMetadata({ searchParams }: Props) {
  return {
    title: "Subventions de l’État aux associations et entreprises",
    alternates: { canonical: path },
    ...listingRobotsMetadata(Object.keys(await searchParams).length > 0),
  };
}

export default async function Grants({ searchParams }: Props) {
  const [{ funding, asOf }, params] = await Promise.all([getBudgetEdition(), searchParams]);
  const key = params.vue === "entreprises" || params.vue === "presse" ? params.vue : "associations";
  const config = sections[key];
  const edition =
    key === "entreprises"
      ? (funding.companies.find((r) => String(r.year) === params.annee) ??
        funding.companies.at(-1)!)
      : key === "associations"
        ? funding.associations
        : funding.press;
  const max = edition.rows[0]!.amount;
  return (
    <>
      <header className="max-w-3xl">
        <h1 className="font-display text-3xl font-bold sm:text-4xl">Subventions de l’État</h1>
        <p className="mt-3 text-lg">
          Quels bénéficiaires apparaissent en tête des registres publics&nbsp;? Explorez chaque
          dispositif selon son exercice et retrouvez les montants dans le document d’origine.
        </p>
      </header>
      <nav aria-label="Registres des subventions" className="flex flex-wrap gap-2">
        {Object.entries(sections).map(([id, s]) => (
          <Link
            key={id}
            href={id === "associations" ? path : path + "?vue=" + id}
            aria-current={id === key ? "page" : undefined}
            className="inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-bold hover:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground"
          >
            {s.label}
          </Link>
        ))}
      </nav>
      <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-6">
        <div className="text-sm font-bold text-muted-foreground">Exercice {edition.year}</div>
        <h2 className="font-display text-2xl font-bold">{config.heading}</h2>
        <p className="max-w-4xl">{config.description}</p>
        {key === "entreprises" && funding.companies.length > 1 && (
          <nav aria-label="Année d’octroi" className="flex flex-wrap gap-3">
            {funding.companies.map((r) => (
              <Link
                className="text-link underline"
                key={r.year}
                href={path + "?vue=entreprises&annee=" + r.year}
              >
                {r.year}
              </Link>
            ))}
          </nav>
        )}
        <a className="text-sm text-link underline" href={edition.source}>
          {config.publisher}
        </a>
        <table className="w-full border-collapse text-sm">
          <caption className="py-3 text-left font-semibold">
            {edition.rows.length} premiers bénéficiaires du périmètre
          </caption>
          <thead>
            <tr className="border-y text-muted-foreground">
              <th scope="col" className="w-8 py-2 text-left">
                Rang
              </th>
              <th scope="col" className="px-2 text-left">
                Bénéficiaire et source
              </th>
              <th scope="col" className="max-w-28 text-right">
                {config.measure}
              </th>
            </tr>
          </thead>
          <tbody>
            {edition.rows.map((r, i) => (
              <tr key={r.siren} className="border-b align-top">
                <td className="py-3 text-muted-foreground">{i + 1}</td>
                <th scope="row" className="px-2 py-3 text-left font-normal">
                  <a className="font-semibold text-link underline" href={r.source}>
                    {r.name}
                  </a>
                  <span className="block text-xs text-muted-foreground">
                    SIREN {r.siren} · {r.entries} {r.entries === 1 ? "ligne" : "lignes"}
                  </span>
                  {r.lines && (
                    <details className="mt-1 text-xs">
                      <summary className="cursor-pointer text-link">
                        Repères dans le classeur
                      </summary>
                      <p className="mt-1 font-normal">
                        Feuille « Versement 2025 », {r.lines.length === 1 ? "ligne" : "lignes"}{" "}
                        {r.lines.join(", ")}.
                      </p>
                    </details>
                  )}
                </th>
                <td className="py-3 text-right font-semibold tabular-nums">
                  {euros(r.amount / 100)}
                  <div
                    aria-hidden="true"
                    className="ml-auto mt-1 h-1 max-w-36 rounded-full bg-muted"
                  >
                    <div
                      className="ml-auto h-full rounded-full bg-primary"
                      style={{ width: Math.max(0, (r.amount / max) * 100) + "%" }}
                    />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-sm text-muted-foreground">
          Le fichier contient {edition.records.toLocaleString("fr-FR")} lignes identifiables dans le
          périmètre étudié et {edition.unlinked.toLocaleString("fr-FR")} lignes écartées faute de
          SIREN valide.
          {key === "associations"
            ? " La catégorie juridique 92 de l’Insee identifie les associations."
            : " Pour le classement, la forme de société commerciale est vérifiée dans l’Annuaire des Entreprises. Les formes nationales et d’économie mixte identifiées sont exclues. La forme juridique ne renseigne pas à elle seule sur l’actionnariat."}{" "}
          Les périodes et dispositifs se recoupent parfois. Chaque tableau a son propre classement.
        </p>
        {key !== "associations" && (
          <a
            className="text-sm text-link underline"
            href="https://annuaire-entreprises.data.gouv.fr/"
          >
            Vérifier une société par SIREN dans l’Annuaire des Entreprises
          </a>
        )}
      </section>
      <p className="text-sm text-muted-foreground">
        Édition du {dateLabel(asOf)} ·{" "}
        <Link
          className="text-link underline"
          href={BUDGET_PATH + "/organismes-et-rapports#rapports"}
        >
          Consulter le suivi des sources
        </Link>
      </p>
    </>
  );
}
