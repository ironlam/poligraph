import { ArrowRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import type {
  PresidentialComparisonOption,
  PresidentialComparisonSubject,
} from "@/lib/data/presidential-comparison";
import { cn } from "@/lib/utils";

type SubjectGroup = { themeLabel: string; subjects: PresidentialComparisonSubject[] };

/** Subjects arrive in editorial order: grouping keeps the first appearance of each theme. */
function groupByTheme(subjects: PresidentialComparisonSubject[]): SubjectGroup[] {
  const groups = new Map<string, SubjectGroup>();
  for (const subject of subjects) {
    const group = groups.get(subject.theme) ?? { themeLabel: subject.themeLabel, subjects: [] };
    group.subjects.push(subject);
    groups.set(subject.theme, group);
  }
  return [...groups.values()];
}

/**
 * A plain GET form: the comparison is a URL, shareable and usable without JavaScript.
 * Candidates are checkboxes rather than three selects, so the whole field is visible at once and
 * nobody is first by default. The three-candidate cap is enforced by the data layer.
 */
export function ComparisonForm({
  action,
  candidates,
  subjects,
  selectedCandidateSlugs,
  selectedSubjectSlug,
  activeTheme,
}: {
  action: string;
  candidates: PresidentialComparisonOption[];
  subjects: PresidentialComparisonSubject[];
  selectedCandidateSlugs: string[];
  selectedSubjectSlug: string | null;
  /** Set on a theme-wide comparison, so its candidates can be changed without leaving the theme. */
  activeTheme: { slug: string; label: string } | null;
}) {
  return (
    <form action={action} method="get" className="space-y-5 border-t border-border p-4 md:p-6">
      <fieldset aria-describedby="comparison-candidates-hint">
        <legend className="text-sm font-bold">Candidats</legend>
        <p id="comparison-candidates-hint" className="mt-1 text-xs text-muted-foreground-strong">
          Cochez deux ou trois candidats.
        </p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {candidates.map((candidate) => (
            <li key={candidate.candidacyId}>
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-border bg-background px-3 py-1.5 text-sm focus-within:ring-2 focus-within:ring-ring has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:checked]:font-bold">
                <input
                  type="checkbox"
                  name="candidat"
                  value={candidate.slug}
                  defaultChecked={selectedCandidateSlugs.includes(candidate.slug)}
                  className="h-4 w-4 shrink-0 accent-primary"
                />
                <span>
                  {candidate.name}
                  {candidate.partyLabel && (
                    <span className="font-normal text-muted-foreground-strong">
                      , {candidate.partyLabel}
                    </span>
                  )}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      <div className="max-w-md">
        <label htmlFor="comparison-subject" className="mb-1.5 block text-sm font-bold">
          Sujet
        </label>
        <Select
          id="comparison-subject"
          name="sujet"
          defaultValue={selectedSubjectSlug ?? ""}
          required={activeTheme === null}
          className="min-h-11"
        >
          <option value="">
            {activeTheme === null
              ? "Choisir un sujet"
              : `Toutes les mesures du thème ${activeTheme.label}`}
          </option>
          {groupByTheme(subjects).map((group) => (
            <optgroup key={group.themeLabel} label={group.themeLabel}>
              {group.subjects.map((subject) => (
                <option key={subject.slug} value={subject.slug}>
                  {subject.label}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
      </div>

      {/* A chosen subject wins over the theme, so the hidden field only keeps the wide view. */}
      {activeTheme !== null && <input type="hidden" name="theme" value={activeTheme.slug} />}

      <button
        type="submit"
        className={cn(buttonVariants({ variant: "default" }), "min-h-11 w-full sm:w-auto")}
      >
        Comparer
        <ArrowRight aria-hidden="true" />
      </button>
    </form>
  );
}
