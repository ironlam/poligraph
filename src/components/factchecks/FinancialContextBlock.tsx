import {
  FINANCIAL_CONTEXT_LABELS,
  FINANCIAL_DECLARATION_LABELS,
} from "@/config/factcheck-financial-context";
import { getPublicFinancialContext } from "@/lib/data/factcheck-financial-context";
import type { PublicFinancialReference } from "@/lib/data/factcheck-financial-context";

export function FinancialContextReferences({
  references,
}: {
  references: PublicFinancialReference[];
}) {
  if (references.length === 0) return null;
  return (
    <section aria-labelledby="hatvp-context-title" className="mt-8 rounded-lg border p-4">
      <h2 id="hatvp-context-title" className="font-display text-lg font-bold">
        Déclarations à la HATVP
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Ces documents apportent un contexte sur les finances de la personne concernée. Ils ne
        constituent pas une nouvelle vérification de la déclaration citée.
      </p>
      <ul className="mt-3 space-y-3">
        {references.map((ref, i) => (
          <li key={`${ref.subjectSlug}-${ref.declarationType}-${ref.publicationYear}-${i}`}>
            <p className="font-medium">
              {ref.subjectName} · {FINANCIAL_CONTEXT_LABELS[ref.topic]}
            </p>
            <a
              href={ref.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${FINANCIAL_DECLARATION_LABELS[ref.declarationType]} de ${ref.subjectName}, HATVP, nouvel onglet`}
              className="inline-flex min-h-11 items-center text-sm text-primary underline underline-offset-2"
            >
              {FINANCIAL_DECLARATION_LABELS[ref.declarationType]}, publiée en {ref.publicationYear}
            </a>
            <p className="text-xs text-muted-foreground">
              Période retenue : {ref.periodStartYear}
              {ref.periodEndYear !== ref.periodStartYear ? ` à ${ref.periodEndYear}` : ""}. Source :
              HATVP.
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export async function FinancialContextBlock({
  factCheckId,
  slug,
}: {
  factCheckId: string;
  slug: string;
}) {
  return (
    <FinancialContextReferences references={await getPublicFinancialContext(factCheckId, slug)} />
  );
}
