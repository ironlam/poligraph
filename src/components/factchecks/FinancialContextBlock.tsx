import Link from "next/link";
import { FileText } from "lucide-react";
import {
  FINANCIAL_CONTEXT_LABELS,
  FINANCIAL_DECLARATION_LABELS,
} from "@/config/factcheck-financial-context";
import type { PublicFinancialReference } from "@/lib/data/factcheck-financial-context";

export function FinancialContextReferences({
  references,
  candidatesHref,
}: {
  references: PublicFinancialReference[];
  /**
   * The presidential « Patrimoine et intérêts » page, set by the caller when a person concerned
   * has a row on it. Null or absent: no link.
   */
  candidatesHref?: string | null;
}) {
  if (references.length === 0) return null;
  return (
    <section
      aria-labelledby="hatvp-context-title"
      className="flex min-w-0 flex-col gap-3 rounded-2xl border bg-teinte p-5"
    >
      <h3
        id="hatvp-context-title"
        className="flex items-center gap-2.5 font-display text-[17px] font-bold"
      >
        <span
          aria-hidden="true"
          className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-lg bg-card text-primary"
        >
          <FileText className="h-[18px] w-[18px]" />
        </span>
        Déclarations à la HATVP
      </h3>
      <p className="text-[13px] leading-normal text-muted-foreground-strong">
        Ces documents apportent un contexte sur les finances de la personne concernée. Ils ne
        constituent pas une nouvelle vérification de la déclaration citée.
      </p>
      <ul className="flex flex-col gap-2">
        {references.map((ref, i) => (
          <li key={`${ref.subjectSlug}-${ref.declarationType}-${ref.publicationYear}-${i}`}>
            <a
              href={ref.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${FINANCIAL_DECLARATION_LABELS[ref.declarationType]} de ${ref.subjectName}, HATVP, nouvel onglet`}
              className="group flex flex-col gap-0.5 rounded-lg border bg-card p-3 text-foreground"
            >
              <span className="text-xs text-muted-foreground">
                {ref.subjectName} · {FINANCIAL_CONTEXT_LABELS[ref.topic]}
              </span>
              <span className="text-sm font-bold link-inline">
                {FINANCIAL_DECLARATION_LABELS[ref.declarationType]}, publiée en{" "}
                {ref.publicationYear}
              </span>
              <span className="text-xs text-muted-foreground">
                Période retenue : {ref.periodStartYear}
                {ref.periodEndYear !== ref.periodStartYear ? ` à ${ref.periodEndYear}` : ""}. Source
                : HATVP.
              </span>
            </a>
          </li>
        ))}
      </ul>
      {candidatesHref && (
        <Link
          href={candidatesHref}
          prefetch={false}
          className="link-inline inline-flex min-h-11 items-center text-sm font-bold"
        >
          Patrimoine et intérêts des candidats à la présidentielle 2027
        </Link>
      )}
    </section>
  );
}
