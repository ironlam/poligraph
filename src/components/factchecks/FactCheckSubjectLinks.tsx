import Link from "next/link";
import type { FactCheckSubjectLinks as SubjectLinksData } from "@/lib/data/factcheck-subject-links";

export interface FactCheckSubject extends SubjectLinksData {
  slug: string;
  fullName: string;
  /** The person's fact-check landing (`factCheckPoliticianPath`), passed in like FactCheckPeople. */
  landingHref: string;
}

const linkClass =
  "inline-flex min-h-11 w-full items-center justify-center rounded-lg border bg-card px-4 text-sm font-bold hover:bg-muted transition-colors";

/** Label of the link to the person's landing, which holds `count` fact-checks (this one included). */
export function landingLinkLabel(count: number): string {
  if (count > 1) return `Voir les ${count.toLocaleString("fr-FR")} vérifications`;
  return "Voir sa page de vérifications";
}

/**
 * On a fact-check without a single author, one card per person it names on a confirmed mention:
 * their fact-check landing, their asset declarations, their candidate fiche. Each link shows only
 * when the base holds what it opens. Fixed labels, no generated text, same format for everyone.
 */
export function FactCheckSubjectLinks({ subjects }: { subjects: FactCheckSubject[] }) {
  if (subjects.length === 0) return null;
  return (
    <>
      {subjects.map((subject) => {
        const headingId = `verifie-sur-${subject.slug}`;
        return (
          <section
            key={subject.slug}
            aria-labelledby={headingId}
            className="flex min-w-0 flex-col gap-3 rounded-2xl border bg-card p-5"
          >
            <h3 id={headingId} className="font-display text-[17px] font-bold">
              Tout ce qui a été vérifié sur {subject.fullName}
            </h3>
            <ul className="grid grid-cols-2 gap-2">
              <li className="col-span-full">
                <Link prefetch={false} href={subject.landingHref} className={linkClass}>
                  {landingLinkLabel(subject.factCheckCount)}
                </Link>
              </li>
              {subject.hasPublishedAssetDeclaration && (
                <li className="max-[360px]:col-span-full">
                  <Link
                    prefetch={false}
                    href={`/politiques/${subject.slug}?tab=patrimoine`}
                    className={linkClass}
                  >
                    Ses déclarations de patrimoine
                  </Link>
                </li>
              )}
              {subject.hasCandidacy && (
                <li className="max-[360px]:col-span-full">
                  <Link
                    prefetch={false}
                    href={`/elections/presidentielle-2027/candidats/${subject.slug}`}
                    className={linkClass}
                  >
                    Sa fiche de candidat 2027
                  </Link>
                </li>
              )}
            </ul>
          </section>
        );
      })}
    </>
  );
}
