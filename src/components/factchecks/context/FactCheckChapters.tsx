import { FactCheckPeople, type FactCheckPerson } from "@/components/factchecks/FactCheckPeople";
import {
  FactCheckSubjectLinks,
  type FactCheckSubject,
} from "@/components/factchecks/FactCheckSubjectLinks";
import { FinancialContextReferences } from "@/components/factchecks/FinancialContextBlock";
import { getPublicFinancialContext } from "@/lib/data/factcheck-financial-context";
import { getPresidentialHatvpDeclarations } from "@/lib/data/presidential-hatvp-declarations";
import { candidatesDeclarationsHref } from "@/lib/presidentielle/hatvp-declarations";
import { PRESIDENTIELLE_2027_SLUG } from "@/lib/presidentielle/themes";
import type { FactCheckContext } from "@/lib/data/factcheck-context";
import {
  CandidacyBlock,
  ChapterHeading,
  ChapterRow,
  ClaimDayBlock,
  ParliamentLinkBlock,
  PartyBlock,
  ProgrammeThemeBlock,
  RecordBlock,
  ThemeVotesBlock,
  sitsInParliament,
} from "./FactCheckContextBlocks";

/** Which of the three chapters have something to show, and the number each one gets. */
export function chapterNumbers(
  context: FactCheckContext,
  people: { claimants: number; subjects: number; subjectLinks: number; references: number }
): { people: number | null; parliament: number | null; programme: number | null } {
  const { author } = context;
  const visible = {
    people:
      Boolean(author && context.record) ||
      (!author && people.claimants > 0) ||
      people.subjects > 0 ||
      people.subjectLinks > 0 ||
      people.references > 0,
    parliament:
      author !== null &&
      (sitsInParliament(author) || context.claimDay !== null || context.themeVotes !== null),
    programme:
      author !== null &&
      (context.candidacy !== null ||
        Boolean(context.themeProgramme?.measures.length) ||
        context.party !== null),
  };
  // An empty chapter is hidden and the next ones are numbered on from the last one shown.
  let n = 0;
  return {
    people: visible.people ? ++n : null,
    parliament: visible.parliament ? ++n : null,
    programme: visible.programme ? ++n : null,
  };
}

/**
 * The context of a fact-check in three numbered chapters: who speaks and who is cited, the
 * author's votes, the 2027 programme and the party. A block keeps the condition it had before the
 * redesign; a chapter shows when one of its blocks does.
 */
export async function FactCheckChapters({
  context: contextPromise,
  factCheckId,
  slug,
  claimants,
  subjects,
  subjectLinks,
}: {
  context: Promise<FactCheckContext>;
  factCheckId: string;
  slug: string;
  claimants: FactCheckPerson[];
  subjects: FactCheckPerson[];
  subjectLinks: FactCheckSubject[];
}) {
  // Human-selected financial references never feed metadata or the indexation verdict.
  const [context, references] = await Promise.all([
    contextPromise,
    getPublicFinancialContext(factCheckId, slug),
  ]);
  // Read only when a reference exists: the link goes to the candidates' declarations when one
  // of the persons concerned has a row there.
  const declarations =
    references.length > 0 ? await getPresidentialHatvpDeclarations(PRESIDENTIELLE_2027_SLUG) : null;
  const candidatesHref = candidatesDeclarationsHref(
    references.map((reference) => reference.subjectSlug),
    declarations?.candidates ?? []
  );
  // The author already shows in the banner; other claimants get their own card.
  const claimantCard = context.author ? [] : claimants;
  const numbers = chapterNumbers(context, {
    claimants: claimantCard.length,
    subjects: subjects.length,
    subjectLinks: subjectLinks.length,
    references: references.length,
  });
  const hasSide =
    claimantCard.length > 0 ||
    subjects.length > 0 ||
    subjectLinks.length > 0 ||
    references.length > 0;

  return (
    <>
      {numbers.people !== null && (
        <section aria-labelledby="fc-chapitre-personnes" className="flex flex-col gap-5">
          <ChapterHeading
            n={numbers.people}
            id="fc-chapitre-personnes"
            title="Qui parle, qui est cité"
          />
          <ChapterRow>
            <RecordBlock context={context} />
            {hasSide && (
              <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-5">
                <FactCheckPeople people={claimantCard} variant="claimant" />
                <FactCheckPeople people={subjects} variant="subject" />
                <FactCheckSubjectLinks subjects={subjectLinks} />
                <FinancialContextReferences
                  references={references}
                  candidatesHref={candidatesHref}
                />
              </div>
            )}
          </ChapterRow>
        </section>
      )}

      {numbers.parliament !== null && (
        <section aria-labelledby="fc-chapitre-parlement" className="flex flex-col gap-5">
          <ChapterHeading n={numbers.parliament} id="fc-chapitre-parlement" title="Au Parlement" />
          <ParliamentLinkBlock context={context} />
          <ChapterRow>
            <ClaimDayBlock context={context} />
            <ThemeVotesBlock context={context} />
          </ChapterRow>
        </section>
      )}

      {numbers.programme !== null && (
        <section aria-labelledby="fc-chapitre-2027" className="flex flex-col gap-5">
          <ChapterHeading n={numbers.programme} id="fc-chapitre-2027" title="2027 et son parti" />
          <ChapterRow>
            <CandidacyBlock context={context} />
            <ProgrammeThemeBlock context={context} />
            <PartyBlock context={context} />
          </ChapterRow>
        </section>
      )}
    </>
  );
}
