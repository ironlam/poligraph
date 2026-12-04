import Link from "next/link";
import { BRAND_RED } from "@/config/brand";
import { cn } from "@/lib/utils";

export interface FactCheckPerson {
  slug: string;
  fullName: string;
  partyShortName: string | null;
  /** "M." or "Mme", to agree the sentence that says the person is not the author. */
  civility?: string | null;
  /**
   * The person's fact-check landing, set for a subject on a confirmed mention of a page with a
   * single author. A page without one carries the link in FactCheckSubjectLinks instead.
   */
  landingHref?: string | null;
}

interface FactCheckPeopleProps {
  people: FactCheckPerson[];
  /**
   * `claimant`: the people who made the checked statement. `subject`: people the fact-check names
   * without them being its author, under a red edge and a sentence that says so, so the two never
   * read alike.
   */
  variant: "claimant" | "subject";
}

function initials(fullName: string): string {
  return fullName
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase())
    .slice(0, 2)
    .join("");
}

function notAuthorSentence(person: FactCheckPerson): string {
  const woman = person.civility === "Mme";
  return woman
    ? "est mentionnée dans ce fact-check. Elle n'est pas l'autrice de la déclaration."
    : "est mentionné dans ce fact-check. Il n'est pas l'auteur de la déclaration.";
}

const partyPillClass =
  "inline-flex rounded-full bg-muted px-2 text-xs font-bold text-muted-foreground-strong";

export function FactCheckPeople({ people, variant }: FactCheckPeopleProps) {
  if (people.length === 0) return null;
  const plural = people.length > 1;
  const isClaimant = variant === "claimant";
  const headingId = isClaimant ? "fc-claimants" : "fc-people";

  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "flex min-w-0 flex-col gap-3 rounded-2xl border bg-card p-5",
        !isClaimant && "border-l-4"
      )}
      style={isClaimant ? undefined : { borderLeftColor: BRAND_RED }}
    >
      <h3 id={headingId} className="font-display text-[17px] font-bold">
        {isClaimant
          ? `Auteur${plural ? "s" : ""} de la déclaration`
          : `Personne${plural ? "s" : ""} mentionnée${plural ? "s" : ""} dans ce fact-check`}
      </h3>
      <ul className="flex flex-col gap-3">
        {people.map((person) => (
          <li key={person.slug} className="flex flex-col gap-2">
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-teinte font-display font-extrabold text-primary"
              >
                {initials(person.fullName)}
              </span>
              <p className="text-sm leading-normal">
                <Link
                  prefetch={false}
                  href={`/politiques/${person.slug}`}
                  className="relative font-bold text-foreground hover:underline after:absolute after:inset-x-0 after:-inset-y-3 after:content-['']"
                >
                  {person.fullName}
                </Link>{" "}
                {person.partyShortName && (
                  <span className={partyPillClass}>{person.partyShortName}</span>
                )}
                {!isClaimant && (
                  <>
                    <br />
                    {notAuthorSentence(person)}
                  </>
                )}
              </p>
            </div>
            {!isClaimant && person.landingHref && (
              <Link
                prefetch={false}
                href={person.landingHref}
                className="inline-flex min-h-11 items-center justify-center rounded-lg border px-4 text-sm font-bold hover:bg-muted transition-colors"
              >
                Toutes les vérifications sur {person.fullName}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
