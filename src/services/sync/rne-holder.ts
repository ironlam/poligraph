import { Judgement } from "@/generated/prisma";

import { JaroWinklerComparator } from "@/lib/identity";

import { IDENTITY_THRESHOLDS, scoreCandidate } from "@/lib/identity";
import type { CachedPolitician, ScoringInput } from "@/lib/identity";
import { sameCalendarDay } from "./rne-parse";

export interface HolderFacts {
  firstName: string | null;
  lastName: string | null;
  birthDate: Date | null;
}

export type HolderVerdict = "SAME" | "DIFFERENT" | "UNDECIDED";

/** Accent-free uppercase words, keeping boundaries: "D'harambure" becomes ["D", "HARAMBURE"]. */
function nameWords(value: string | null): string[] {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

/**
 * Whether two name parts agree, disagree, or cannot be told apart.
 *
 * Written for surnames, which must agree before anything else is scored, and reused on first
 * names to recognise a name of use against a birth name.
 *
 * `resolveBatch` looks candidates up by normalized last name first (resolver.ts) and only
 * then calls `scoreCandidate` to rank them, so the scorer assumes the last name already
 * agrees: the legacy combiner weighs birth date, department, first name and gender, and
 * nothing else. Calling the scorer directly would skip that gate, and two different people
 * sharing a first name and a birth date would come back SAME.
 *
 * Three tiers, because DIFFERENT is destructive here: it closes a mandate and creates
 * another. Only a clear agreement earns SAME, only a clear disagreement earns DIFFERENT, and
 * everything ambiguous stops the pipeline instead of rewriting it.
 *
 * 1. Same words, or the same letters once spacing is dropped. Covers the register's civil
 *    names against our usage names ("DE LA POEZE D'HARAMBURE" holds "D'HARAMBURE") and the
 *    particle written either way ("DE LA TOUR" and "DELATOUR" are one person).
 * 2. One is a substring of the other but neither of the above. "MARTIN" sits inside
 *    "MARTINEZ" without being the same name, so this is a question, not an answer.
 * 3. Nothing in common: a real succession.
 */
function nameVerdict(a: string | null, b: string | null): HolderVerdict {
  const left = nameWords(a);
  const right = nameWords(b);
  if (left.length === 0 || right.length === 0) return "UNDECIDED";

  const [shorter, longer] = left.length <= right.length ? [left, right] : [right, left];
  const words = new Set(longer);
  if (shorter.every((word) => words.has(word))) return "SAME";

  const leftGlued = left.join("");
  const rightGlued = right.join("");
  if (leftGlued === rightGlued) return "SAME";
  if (leftGlued.includes(rightGlued) || rightGlued.includes(leftGlued)) return "UNDECIDED";

  return "DIFFERENT";
}

const firstNameComparator = new JaroWinklerComparator();

/**
 * How close two first names are, above which a difference is a spelling and not another person.
 *
 * Measured on the pairs this sync actually meets: the spellings and civil-name variants score
 * 0.880 and above ("Frank" against "Franck" 0.967, "Ann" against "Anne" 0.942, "Christophe
 * Gilbert Robert" against "Christophe" 0.880), while genuinely different first names score
 * 0.456 and below ("Bernard" against "Patrick" 0.429, "Yohann" against "Cédric" 0.000). The gap
 * is wide and the threshold sits in the middle of it.
 */
const FIRST_NAME_SIMILARITY = 0.8;

/**
 * Whether a difference between two first names is a way of writing the same one.
 *
 * A matching birth date confirms a holder only if the first name agrees too. Without this,
 * Yohann Perrin, mayor of Champagne in Ardèche, born the same day as senator Cédric Perrin, had
 * his mandate attached to the senator's profile. A shared surname and a shared birth date are
 * not rare enough, on 34 687 communes, to stand alone.
 */
function firstNamesAgree(a: string | null, b: string | null): boolean {
  const verdict = nameVerdict(a, b);
  if (verdict === "SAME") return true;
  if (verdict === "UNDECIDED") return true;
  return (
    firstNameComparator.compare(nameWords(a).join(" "), nameWords(b).join(" ")) >=
    FIRST_NAME_SIMILARITY
  );
}

/**
 * Whether an occupancy can be closed on this date without contradicting itself.
 *
 * The register lags. If it still names a predecessor whose term started before the mandate we
 * hold, closing that mandate would stamp an end date earlier than its own start, which is
 * corrupt data. Two sources disagreeing is a question for a human, not a write.
 */
export function isChronologicallyClosable(startDate: Date, endDate: Date): boolean {
  return endDate.getTime() >= startDate.getTime();
}

/**
 * Whether the stale sweep may run for this invocation.
 *
 * Phase 3 closes a mandate whose commune is absent from the file. Under `--limit` the file it
 * compares against is a truncated slice, so "absent from the file" silently means "past the
 * limit": a 100-row preview reported 21 592 closures against a 34 687-row register. The sweep
 * only means anything when the whole file was read.
 */
export function shouldRunStaleSweep(options: { limit?: number }): boolean {
  return options.limit === undefined;
}

/**
 * How far apart two terms of the same person must start to be two terms.
 *
 * A register that has not caught up repeats the start date of the term we already closed,
 * give or take how each source rounds it. A genuine re-election is years later: the closest
 * real pair measured on the register starts 130 days apart, a mayor who took office mid-term
 * in November 2025 and was re-elected in March 2026. A month leaves that untouched and still
 * catches a repeat.
 */
const TERM_SEPARATION_MS = 31 * 86_400_000;

/**
 * Whether the register is opening a later term, or repeating one we already hold.
 *
 * Compared on the START date, never on the end. `reconcile-municipales` closed the 2020 terms
 * on 26 March 2026 while the register opens the new ones on the 20th, so every legitimate
 * re-election overlaps its own predecessor by six days: 1 526 of 1 607 would be rejected by an
 * end-date comparison. 69 of those closed mandates have no end date at all.
 *
 * Getting this wrong revives a former mayor. `reconcile-municipales` only creates successors
 * above 1 000 inhabitants, so a smaller commune can sit with no mayor at all, and an
 * out-of-date register naming its former one would reopen a term overlapping the closed one.
 */
export function isFurtherTerm(priorStart: Date, registerStart: Date): boolean {
  return registerStart.getTime() - priorStart.getTime() > TERM_SEPARATION_MS;
}

/** Same name, allowing only for case, accents and punctuation. Inclusion is not equality. */
function isExactName(a: string | null, b: string | null): boolean {
  const left = nameWords(a);
  const right = nameWords(b);
  if (left.length === 0 || right.length === 0) return false;
  if (left.length === right.length && left.every((word, i) => word === right[i])) return true;
  // "Dupont-Aignan" against "Dupont Aignan": the separator is not part of the name.
  return left.join("") === right.join("");
}

/**
 * How two name parts relate, in one word, for the file a human arbitrates.
 *
 * Four words and not three, because two different rules read these names: `compareHolder`
 * accepts inclusion ("Philippe" inside "Philippe Pierre"), `canAdoptByName` demands equality.
 * Calling both "concorde" tells the reader a rule should have applied where it could not.
 */
export function describeNameRelation(a: string | null, b: string | null): string {
  if (isExactName(a, b)) return "identique";
  const verdict = nameVerdict(a, b);
  if (verdict === "SAME") return "compatible";
  return verdict === "DIFFERENT" ? "diffère" : "incertain";
}

/**
 * Whether a commune's sitting mayor can be adopted on the strength of the name alone.
 *
 * This is the one place where an identity is settled without a birth date, so it is written as
 * a rule and not hidden inside a scorer. 1 177 mayors published from the 2026 municipal
 * results carry no birth date, so `compareHolder` has no discriminating signal and answers
 * UNDECIDED for every one of them, including the ones whose name matches the register
 * character for character.
 *
 * Copying the register's birth date onto those profiles would settle it too, and worse: the
 * date would become indistinguishable from a sourced one, and every later comparison would
 * return SAME by construction, having compared that date with itself. The decision belongs in
 * the code, where it is visible, counted and revocable.
 *
 * What makes the name enough here is the commune. One commune has one mayor at a time, so an
 * exact full name inside it is an identity, where the same name across France is not.
 *
 * Four conditions, and all of them are needed:
 *
 * 1. `compareHolder` returned UNDECIDED. A verdict reached on evidence is never overridden.
 * 2. Our profile carries no birth date. With one, the comparison had a signal and used it.
 * 3. Both first name and last name are equal, not merely included in one another. "Guy"
 *    against "Guy Raoul" is probably the same person, and probably is not enough to write.
 * 4. The register names this commune once. A file that contradicts itself about a commune
 *    cannot have a name identify anyone in it.
 *
 * The caller guarantees the mandate belongs to this commune: it was looked up by commune id.
 */
export function canAdoptByName(input: {
  verdict: HolderVerdict;
  incoming: HolderFacts;
  current: HolderFacts;
  uniqueRegisterRow: boolean;
}): boolean {
  if (input.verdict !== "UNDECIDED") return false;
  if (!input.uniqueRegisterRow) return false;
  if (input.current.birthDate !== null) return false;

  return (
    isExactName(input.incoming.firstName, input.current.firstName) &&
    isExactName(input.incoming.lastName, input.current.lastName)
  );
}

/** What Phase 2 does with a profile Phase 1 just created. */
export type Phase2Action = "merge" | "draft" | "keep";

/**
 * Whether a freshly imported profile could plausibly duplicate the candidate the resolver picked.
 *
 * Phase 2 asks a narrower question than the rest of this file, and the burden of proof runs the
 * other way. Everywhere else the destructive act is closing a mandate, so a doubt protects.
 * Here the destructive act is holding a profile back: an unpublished mayor is an elected mayor
 * missing from the site. So it is the holding back that has to be justified.
 *
 * Evidence AGAINST a duplicate, and either one is enough:
 *
 * - Two known birth dates that diverge. 1 536 of the 2 647 profiles the first full run held
 *   back are this: "Catherine Hervieu" the mayor scored 1.00 against "Catherine Hervieu" the
 *   deputy, born on another day. The resolver's score is built to screen a name against the
 *   whole country and does not penalise that.
 * - A different first name when no birth date can be compared. 1 096 more. The surname is
 *   shared by definition, the resolver having looked candidates up by it, so the first name is
 *   the only signal left and a different one argues against.
 *
 * Not one of those 2 647 had a matching birth date.
 */
export function couldDuplicate(incoming: HolderFacts, candidate: HolderFacts): boolean {
  const verdict = compareHolder(incoming, candidate);
  if (verdict === "DIFFERENT") return false;
  if (verdict === "SAME") return true;
  return nameVerdict(incoming.firstName, candidate.firstName) !== "DIFFERENT";
}

/**
 * What to do with a freshly imported profile once the resolver has judged it.
 *
 * Two opinions, not one. The resolver ranks candidates by a score built for screening a name
 * against the whole country; `couldDuplicate` asks whether the evidence leaves room for a
 * duplicate at all. The score alone is not enough in either direction.
 *
 * `merge` moves the mandates onto the existing profile and DELETES this one, which cannot be
 * undone, so evidence of two people vetoes it whatever the score says.
 *
 * `draft` is the answer to a doubt that survives both opinions, and it costs a real mayor
 * their page until a human looks.
 *
 * `keep` publishes: a mayor with no namesake at all, or a namesake the evidence separates.
 */
export function decidePhase2Action(
  judgement: Judgement | "NEW" | null,
  couldBeDuplicate: boolean
): Phase2Action {
  if (!couldBeDuplicate) return "keep";
  if (judgement === Judgement.SAME) return "merge";
  if (judgement === Judgement.UNDECIDED) return "draft";
  return "keep";
}

/**
 * Whether a mayor's mandate is a sourced manual correction the register has not caught up with
 * (#1662). An admin enters the mayor of a partial election, or the one in office after an
 * annulment, with the act that proves it; a register published before that entry cannot know of
 * it, and must not close it, retitle it or move its dates. A register published after the entry
 * is judged as usual: it then confirms the correction, or names a later mayor.
 *
 * Compared on the register's publication date, never on the day we read it. An unreadable
 * publication date protects the correction: in doubt, nothing is written.
 */
export function isCorrectedAfterRegister(
  mandate: { source: string | null; createdAt: Date },
  registerConfirmedAt: Date | null
): boolean {
  if (mandate.source !== "MANUAL") return false;
  return (
    registerConfirmedAt === null || registerConfirmedAt.getTime() < mandate.createdAt.getTime()
  );
}

/** What Phase 1 does with one register row. Nothing here writes; the caller executes. */
export type Phase1Action =
  | "update"
  | "close-and-create"
  | "adopt"
  | "close-incumbent-and-create"
  | "new-term"
  | "create"
  | "skip";

/**
 * The seven paths Phase 1 can take, as one pure decision.
 *
 * They were scattered across nested branches, and every guard added over successive reviews
 * opened a path nobody had named: an UNDECIDED that created a duplicate, a DIFFERENT that
 * left two current mayors, a close that predated its own start. Pulling the decision out
 * makes each combination visible and testable in a table, and leaves the caller with nothing
 * to decide.
 *
 * `skip` is the answer to every doubt: it writes nothing and the row is reported.
 */
export function decidePhase1Action(input: {
  /**
   * The register-sourced mandate for this INSEE code, if we still hold one. `corrected`: a manual
   * correction newer than the register (`isCorrectedAfterRegister`), which nothing may touch.
   */
  existing: { verdict: HolderVerdict; closable: boolean; corrected?: boolean } | null;
  /** False when the INSEE code is absent from our Commune table: no safe incumbent lookup. */
  hasCommuneId: boolean;
  /** A current mayor for the same commune under any other source. */
  incumbent: { verdict: HolderVerdict; closable: boolean; corrected?: boolean } | null;
  /**
   * A closed mandate for this commune. It answers "do we already hold this person", never
   * "who is mayor": a closed mandate makes no claim about the present.
   */
  priorTerm: { verdict: HolderVerdict; furtherTerm: boolean } | null;
}): Phase1Action {
  if (input.existing) {
    if (input.existing.corrected) return "skip";
    if (input.existing.verdict === "SAME") return "update";
    if (input.existing.verdict === "UNDECIDED") return "skip";
    return input.existing.closable ? "close-and-create" : "skip";
  }

  if (input.hasCommuneId && input.incumbent) {
    if (input.incumbent.corrected) return "skip";
    if (input.incumbent.verdict === "SAME") return "adopt";
    if (input.incumbent.verdict === "UNDECIDED") return "skip";
    return input.incumbent.closable ? "close-incumbent-and-create" : "skip";
  }

  // Nobody is in place. A closed mandate held by the person the register names means either a
  // further term for them, or a register still describing the term we closed.
  if (input.priorTerm?.verdict === "SAME") {
    return input.priorTerm.furtherTerm ? "new-term" : "skip";
  }

  // We cannot tell whether the closed mandate is the same person. Creating would publish a
  // second profile for someone real, and Phase 2 would not merge it: `resolveBatch` looks
  // candidates up by normalized last name, which is exactly what differs in these rows
  // (a married name, or a typo in either name).
  if (input.priorTerm?.verdict === "UNDECIDED") return "skip";

  return "create";
}

/**
 * Whether the register row and the current holder of a mandate are the same person.
 *
 * Both verdicts need positive evidence, because both are acted on. SAME refreshes a profile's
 * civil status; DIFFERENT closes a sitting mayor's mandate and publishes a second profile for
 * the commune. Anything short of evidence is UNDECIDED, and UNDECIDED writes nothing.
 *
 * Evidence of the same person: the birth dates are the same day, and either the surnames
 * agree or the first names do. One commune has one mayor at a time, so an exact birth date
 * plus agreement on either half of the name settles it; names vary between civil and usage
 * forms, and between a birth name and a married one, while the date does not.
 * Evidence of a different person: two known birth dates that disagree, or two surnames with
 * nothing in common while both birth dates are known.
 *
 * What is deliberately NOT evidence of a different person:
 *
 * - A missing birth date on either side. The register lags the March 2026 municipal results,
 *   and mayors elected then often have no birth date on file: closing their mandate on a name
 *   comparison alone would let a stale register overrule an election.
 * - A low resolver score while the birth dates agree. The first-name signal knows only exact
 *   and substring, no edit distance, so "Franck" against "Frank" scores 0.36. With the surname
 *   agreeing and the birth date matching to the day, a spelling variant is not a succession
 *   and not a doubt either: it is the same person, written twice.
 */
export function compareHolder(incoming: HolderFacts, current: HolderFacts): HolderVerdict {
  // First, because every verdict below rests on it. A comparison with an unknown birth date
  // on one side has no discriminating signal in either direction.
  if (incoming.birthDate === null || current.birthDate === null) return "UNDECIDED";

  const byName = nameVerdict(incoming.lastName, current.lastName);
  if (byName === "UNDECIDED") return "UNDECIDED";
  if (byName === "DIFFERENT") {
    // A name of use against a birth name. Two unrelated surnames on the same first name and
    // the same birth date, in the same commune, is someone who married or divorced, not a
    // succession: measured on the register, every row of this shape is one, and 59 of them
    // remained. Calling it a succession would close her mandate and publish her twice, once
    // under each surname; calling it a doubt froze her mandate without ever deciding.
    //
    // This settles who the mandate belongs to. It does NOT settle which name she goes by: the
    // profile keeps the one we already hold and stays unfindable under the other, because
    // `Politician` has a single name and no alias field.
    const byFirstName = nameVerdict(incoming.firstName, current.firstName);
    const sameBirth = sameCalendarDay(incoming.birthDate, current.birthDate);
    return byFirstName === "SAME" && sameBirth ? "SAME" : "DIFFERENT";
  }

  const input: ScoringInput = {
    firstName: incoming.firstName ?? "",
    lastName: incoming.lastName ?? "",
    birthDate: incoming.birthDate,
  };

  const candidate: CachedPolitician = {
    id: "current-holder",
    firstName: current.firstName ?? "",
    lastName: current.lastName ?? "",
    birthDate: current.birthDate,
    departments: [],
    gender: null,
    prominenceScore: 0,
  };

  // `score` is the combiner's confidence: `CandidateMatch.confidence` does not exist, and the
  // `fellegiSunter` block that does carry one is only populated when a name-frequency cache is
  // passed in, which would mean a database read per row.
  const { score } = scoreCandidate(input, candidate, new Set<string>());
  if (score >= IDENTITY_THRESHOLDS.AUTO_MATCH) return "SAME";

  // Below the threshold, the birth date decides, on the Paris calendar day and never on the
  // UTC one: a date stored as Paris midnight sits at 23:00Z the day before, while the register
  // is parsed at noon UTC, so a UTC comparison calls two identical dates different.
  //
  // The surname already agrees at this point, and the mandate being compared is the one held
  // for this very commune. What the resolver is scoring below 0.95 is the first name, and
  // measured on the whole register, every single disagreement there is a civil name against a
  // usage name ("Jean Marie Louis" against "Jean Marie", 207 rows) or a spelling ("Franck"
  // against "Frank", 36 rows). None of the 253 carries a differing birth date.
  //
  // AUTO_MATCH is the resolver's rule for ranking candidates across the country, where a name
  // is all there is. Here the commune and an exact birth date are already given, so holding
  // these at UNDECIDED reports 253 communes forever rather than deciding anything.
  if (!sameCalendarDay(incoming.birthDate, current.birthDate)) return "DIFFERENT";

  // The birth date matches, but that alone is not an identity: it has to be the same first name,
  // however it is spelled. Two namesakes born the same day exist across 34 687 communes.
  return firstNamesAgree(incoming.firstName, current.firstName) ? "SAME" : "UNDECIDED";
}
