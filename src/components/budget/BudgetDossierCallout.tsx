import { Coins } from "lucide-react";
import { ActionLink } from "@/components/ui/ActionLink";
import { ContextBlock } from "@/components/ui/ContextBlock";
import { ROUTES } from "@/config/routes";
import { BUDGET_TEXTE_LABELS, type BudgetTexte } from "@/lib/budget/textes";

/**
 * Shown on the legislative dossier of one of the year's two budget texts: says which budget the
 * dossier carries and leads to the page that gathers the structuring votes of both texts and the
 * debt figures. Procedure and links only, nothing on the content of the text.
 */
export function BudgetDossierCallout({
  texte,
  year,
  className,
}: {
  texte: BudgetTexte;
  year: number;
  className?: string;
}) {
  return (
    <ContextBlock
      icon={Coins}
      title={`${BUDGET_TEXTE_LABELS[texte]} ${year}`}
      titleId="budget-du-dossier"
      className={className}
    >
      <p className="max-w-2xl text-sm">
        Ce dossier est l&apos;un des deux textes budgétaires votés chaque automne. Les votes sur ses
        parties et sur son ensemble, ceux de l&apos;autre texte, le vote des candidats à la
        présidentielle 2027 qui siègent au Parlement et les chiffres de la dette publique sont
        réunis sur une page.
      </p>
      <ActionLink href={ROUTES.budgetEtDette}>
        Budget {year} : qui a voté quoi, et la dette publique
      </ActionLink>
    </ContextBlock>
  );
}
