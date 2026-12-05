import { LEGISLATIVE_JOURNEY_STEPS } from "@/config/legislative-journey";
import type { DossierStatus } from "@/generated/prisma";
import type { DossierTimelineEntry } from "@/types/legislation";

/**
 * « Où en est le texte ? » on the scrutin page: the six plain-language steps of
 * LEGISLATIVE_JOURNEY_STEPS, read from the official AN timeline of the dossier.
 *
 * Every state is proven by an act of the timeline (or by the dossier status, itself derived from
 * those acts by the sync). When the acts do not prove a step, it stays « à venir »: the rail may lag
 * a few days behind the procedure, it never runs ahead of it.
 */

export type StepState = "done" | "started" | "todo" | "not_reached";

export interface ProgressStep {
  label: string;
  state: StepState;
  /** One short line under the label. */
  detail: string;
  /** True on the step where this scrutin took place. */
  isVoteStep: boolean;
}

export interface TextProgressView {
  steps: ProgressStep[];
  /** First sentence: where this vote sits in the procedure. Null when the timeline cannot place it. */
  votePlacement: string | null;
  /** Second sentence: where the text stands today, from the acts recorded. */
  textSituation: string | null;
  /** Complete description of the rail, for its role="img" container. */
  ariaLabel: string;
}

interface FlatAct {
  code: string;
  /** Paris calendar day, YYYY-MM-DD. */
  day: string | null;
  voteRefs: string[];
}

type Chamber = "AN" | "SN";

/** A reading of the text: the unit an act and a vote belong to. */
type Reading =
  | { kind: "first"; chamber: Chamber } // AN1 / SN1
  | { kind: "second"; chamber: Chamber } // AN2 / SN2 and beyond
  | { kind: "cmp" }
  | { kind: "nouvelle"; chamber: Chamber }
  | { kind: "definitive"; chamber: Chamber };

const DATE_FMT = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** "2026-12-03" → "3 décembre 2026". */
export function formatDay(day: string): string {
  return DATE_FMT.format(new Date(`${day}T00:00:00Z`)).replace(/^1 /, "1er ");
}

/** AN dates carry an offset ("2026-10-20T00:00:00.000+02:00"): the Paris day is the official one. */
export function parisDay(iso: string | null): string | null {
  if (!iso) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
}

function flatten(entries: DossierTimelineEntry[], out: FlatAct[] = []): FlatAct[] {
  for (const e of entries) {
    out.push({ code: e.code, day: parisDay(e.date), voteRefs: e.voteRefs ?? [] });
    if (e.children) flatten(e.children, out);
  }
  return out;
}

export function readingOf(code: string): Reading | null {
  const numbered = /^(AN|SN)(\d+)(?:-|$)/.exec(code);
  if (numbered) {
    const chamber = numbered[1] as Chamber;
    return numbered[2] === "1" ? { kind: "first", chamber } : { kind: "second", chamber };
  }
  const named = /^(AN|SN)(NLEC|LDEF)(?:-|$)/.exec(code);
  if (named) {
    const chamber = named[1] as Chamber;
    return named[2] === "NLEC" ? { kind: "nouvelle", chamber } : { kind: "definitive", chamber };
  }
  if (/^CMP(?:-|$)/.test(code)) return { kind: "cmp" };
  return null;
}

function readingPhrase(r: Reading): string {
  const where = (c: Chamber) => (c === "AN" ? "à l'Assemblée" : "au Sénat");
  switch (r.kind) {
    case "first":
      return `en première lecture ${where(r.chamber)}`;
    case "second":
      return `en deuxième lecture ${where(r.chamber)}`;
    case "cmp":
      return "sur le texte de la commission mixte paritaire";
    case "nouvelle":
      return `en nouvelle lecture ${where(r.chamber)}`;
    case "definitive":
      return `en lecture définitive ${where(r.chamber)}`;
  }
}

function sameReading(a: Reading, b: Reading): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "cmp") return true;
  return (a as { chamber: Chamber }).chamber === (b as { chamber: Chamber }).chamber;
}

function minDay(days: (string | null)[]): string | null {
  const real = days.filter((d): d is string => d !== null).sort();
  return real[0] ?? null;
}

function maxDay(days: (string | null)[]): string | null {
  const real = days.filter((d): d is string => d !== null).sort();
  return real[real.length - 1] ?? null;
}

export interface TextProgressInput {
  timeline: DossierTimelineEntry[] | null;
  status: DossierStatus;
  filingDate: Date | null;
  /** Scrutin.externalId, matched against the exact voteRefs of decision acts. */
  scrutinExternalId: string;
  /** Scrutin.votingDate: midnight UTC of the voting day. */
  votingDate: Date;
  /** Chamber of the scrutin. */
  chamber: "AN" | "SENAT";
  /** From `scrutinMotionKind(title)`: a motion is placed in words of its own. */
  motion: MotionKind | null;
}

/**
 * Kind of motion read from the official title. A censure motion under article 49, alinéa 2 is
 * tabled against the Government on the deputies' own initiative: it bears on no text. Under
 * alinéa 3 it answers the Government engaging its responsibility on a text.
 */
export type MotionKind = "censure-49-2" | "censure-49-3" | "rejet-prealable" | "autre";

export function scrutinMotionKind(title: string): MotionKind | null {
  const t = title.replace(/\s+/g, " ");
  if (/motion de censure/i.test(t)) {
    if (/article 49,? alin[ée]a 3/i.test(t)) return "censure-49-3";
    if (/article 49,? alin[ée]a 2/i.test(t)) return "censure-49-2";
    return "autre";
  }
  if (/^(la |sur la )?motion de rejet p(r)?[ée]alable/i.test(t)) return "rejet-prealable";
  if (/^(la |sur la )?motion\b/i.test(t)) return "autre";
  return null;
}

/**
 * Whether the chapter « Où en est le texte ? » can speak for this scrutin. Not for a 49-2 censure
 * motion, which bears on no text whatever dossier it is attached to, and not when the official
 * dossier reference of the scrutin names another dossier than the one it is attached to. The six
 * steps describe a bill: other procedures (a resolution has no navette and no promulgation) are
 * not drawn on them.
 */
export function canShowTextChapter(input: {
  motion: MotionKind | null;
  officialDossierRef: string | null;
  dossierExternalId: string;
  dossierNumber: string | null;
}): boolean {
  if (input.motion === "censure-49-2") return false;
  if (!/^(PJL|PPL)/.test(input.dossierNumber ?? "")) return false;
  if (input.officialDossierRef && input.officialDossierRef !== input.dossierExternalId)
    return false;
  return true;
}

function placementSentence(reading: Reading, motion: MotionKind | null): string {
  const where = readingPhrase(reading);
  switch (motion) {
    case "censure-49-3":
      return `Cette motion de censure répond à l'engagement de la responsabilité du Gouvernement sur ce texte (article 49, alinéa 3, de la Constitution). Elle a été votée ${where}.`;
    case "rejet-prealable":
      return `Cette motion de rejet préalable a été votée en séance publique, ${where}.`;
    case "autre":
    case "censure-49-2":
      return `Cette motion a été votée en séance publique, ${where}.`;
    default:
      return `Ce vote a eu lieu en séance publique, ${where}.`;
  }
}

const ENDED: Partial<Record<DossierStatus, string>> = {
  REJETE: "Le texte est enregistré comme rejeté.",
  RETIRE: "Le texte a été retiré.",
  CADUQUE: "Le texte est devenu caduc : il n'a pas été adopté avant la fin de la législature.",
};

export function buildTextProgress(input: TextProgressInput): TextProgressView {
  const acts = flatten(input.timeline ?? []);
  const has = (re: RegExp) => acts.some((a) => re.test(a.code));
  const daysOf = (re: RegExp) => acts.filter((a) => re.test(a.code)).map((a) => a.day);

  // First chamber: the one whose first-reading deposit came first (a Senate text starts with SN1).
  const anDepot = minDay(daysOf(/^AN1-DEPOT$/));
  const snDepot = minDay(daysOf(/^SN1-DEPOT$/));
  const senateFirst = snDepot
    ? !anDepot || snDepot < anDepot
    : has(/^SN1-DEPOT$/) && !has(/^AN1-DEPOT$/);
  const first: Chamber = senateFirst ? "SN" : "AN";
  const other: Chamber = first === "AN" ? "SN" : "AN";

  // --- Raw facts read from the acts ---
  const depotDay =
    minDay(daysOf(new RegExp(`^${first}1-DEPOT$`))) ??
    (input.filingDate ? parisDay(input.filingDate.toISOString()) : null);
  const reportDay = minDay(daysOf(new RegExp(`^${first}1-COM-FOND-RAPPORT$`)));
  const seanceStartDay = minDay(daysOf(new RegExp(`^${first}1-DEBATS-SEANCE$`)));
  const firstDecisionDay = minDay(daysOf(new RegExp(`^${first}1-DEBATS-DEC$`)));
  const hasFirstDecision = has(new RegExp(`^${first}1-DEBATS-DEC$`));
  const navetteRe = new RegExp(`^(${other}1-|AN[2-9]-|SN[2-9]-|CMP|ANNLEC|SNNLEC|ANLDEF|SNLDEF)`);
  const navetteStartDay = minDay(acts.filter((a) => navetteRe.test(a.code)).map((a) => a.day));
  const hasNavette = acts.some((a) => navetteRe.test(a.code));
  const hasCcSaisie = has(/^CC-SAISIE/);
  const ccSaisieDay = minDay(daysOf(/^CC-SAISIE/));
  const hasProm = has(/^PROM(-PUB)?$/);
  const promDay = minDay(daysOf(/^PROM-PUB$/)) ?? minDay(daysOf(/^PROM$/));
  const ldefDecisionDay = maxDay(daysOf(/^(AN|SN)LDEF-DEBATS-DEC$/));
  const cmpDecisionDay = has(/^(AN|SN)NLEC/) ? null : maxDay(daysOf(/^CMP-DEBATS-(AN|SN)-DEC$/));

  const adopted = input.status === "ADOPTE";
  const step6Done = hasProm || adopted;
  // The codes do not say whether a decision adopted or rejected: final adoption is only proven
  // by what can follow it, a referral to the Conseil constitutionnel or the promulgation.
  const step5Done = step6Done || hasCcSaisie || input.status === "CONSEIL_CONSTITUTIONNEL";
  const step4Done = step5Done;
  const step3Done = step4Done || hasFirstDecision || hasNavette;
  const step2Done = step3Done || reportDay !== null || seanceStartDay !== null;
  const ended = ENDED[input.status] ?? null;

  const state = (done: boolean, started: boolean): StepState =>
    done ? "done" : started ? "started" : ended ? "not_reached" : "todo";
  const pending = (s: StepState) => (s === "not_reached" ? "Non atteinte" : "À venir");
  const chamberName = (c: Chamber) => (c === "AN" ? "Assemblée" : "Sénat");

  const s1: StepState = "done";
  const s2 = state(step2Done, false);
  const s3 = state(step3Done, seanceStartDay !== null);
  const s4 = state(step4Done, hasNavette);
  const s5 = state(step5Done, false);
  const s6 = state(step6Done, hasCcSaisie);

  const details: string[] = [
    depotDay ? `Le ${formatDay(depotDay)}` : "Date non publiée",
    s2 === "done"
      ? reportDay
        ? `Rapport déposé le ${formatDay(reportDay)}`
        : "Date du rapport non publiée"
      : pending(s2),
    s3 === "done"
      ? firstDecisionDay
        ? `${chamberName(first)}, décision le ${formatDay(firstDecisionDay)}`
        : `${chamberName(first)}, première lecture`
      : s3 === "started"
        ? `${chamberName(first)}, première lecture. Examen commencé le ${formatDay(seanceStartDay!)}`
        : pending(s3),
    s4 === "done"
      ? "Franchie"
      : s4 === "started"
        ? navetteStartDay
          ? `Commencée le ${formatDay(navetteStartDay)}`
          : "Commencée"
        : pending(s4),
    s5 === "done"
      ? (ldefDecisionDay ?? cmpDecisionDay)
        ? `Le ${formatDay((ldefDecisionDay ?? cmpDecisionDay)!)}`
        : "Date non publiée"
      : pending(s5),
    s6 === "done"
      ? promDay
        ? `Promulgation le ${formatDay(promDay)}`
        : "Promulgation enregistrée"
      : s6 === "started"
        ? ccSaisieDay
          ? `Conseil constitutionnel saisi le ${formatDay(ccSaisieDay)}`
          : "Conseil constitutionnel saisi"
        : pending(s6),
  ];
  const states = [s1, s2, s3, s4, s5, s6];

  // --- Where this vote sits ---
  const voteReading = locateVote(acts, input);
  let voteStep: number | null = null;
  if (voteReading) {
    if (voteReading.kind === "first") voteStep = voteReading.chamber === first ? 2 : 3;
    else if (voteReading.kind === "definitive") voteStep = 4;
    else voteStep = 3;
  }

  const steps: ProgressStep[] = LEGISLATIVE_JOURNEY_STEPS.map((step, i) => ({
    label: step.label.replace(" & ", " et "),
    state: states[i]!,
    detail: details[i]!,
    isVoteStep: voteStep === i,
  }));

  const votePlacement = voteReading ? placementSentence(voteReading, input.motion) : null;

  let textSituation: string | null;
  if (step6Done) {
    textSituation = promDay
      ? `Le texte a été promulgué le ${formatDay(promDay)}.`
      : "Le texte a été promulgué.";
  } else if (hasCcSaisie || input.status === "CONSEIL_CONSTITUTIONNEL") {
    textSituation = ccSaisieDay
      ? `Le Conseil constitutionnel a été saisi le ${formatDay(ccSaisieDay)}.`
      : "Le Conseil constitutionnel a été saisi.";
  } else if (ended) {
    textSituation = ended;
  } else if (voteReading && voteReading.kind !== "cmp") {
    textSituation = decisionSentence(acts, voteReading);
  } else {
    textSituation = null;
  }

  const stateWord: Record<StepState, string> = {
    done: "franchie",
    started: "en cours",
    todo: "à venir",
    not_reached: "non atteinte",
  };
  // The detail is dropped when it only repeats the state (« À venir », « Franchie »).
  const repeatsState = new Set(["À venir", "Non atteinte", "Franchie"]);
  const ariaLabel =
    "Parcours du texte. " +
    steps
      .map((s, i) => {
        const parts = [`Étape ${i + 1}, ${s.label} : ${stateWord[s.state]}.`];
        if (!repeatsState.has(s.detail)) parts.push(`${s.detail}.`);
        if (s.isVoteStep) parts.push("Ce vote a eu lieu à cette étape.");
        return parts.join(" ");
      })
      .join(" ");

  return { steps, votePlacement, textSituation, ariaLabel };
}

/**
 * The reading this scrutin belongs to. An exact voteRef wins; otherwise the sitting acts of the
 * scrutin's chamber held on the voting day. Null when neither places it.
 */
function locateVote(acts: FlatAct[], input: TextProgressInput): Reading | null {
  for (const a of acts) {
    if (a.voteRefs.includes(input.scrutinExternalId)) {
      const r = readingOf(a.code);
      if (r) return r;
    }
  }
  const day = input.votingDate.toISOString().slice(0, 10);
  const prefix = input.chamber === "AN" ? "AN" : "SN";
  const sittings = acts.filter((a) => {
    if (a.day !== day) return false;
    if (/^CMP-DEBATS-(AN|SN)-SEANCE$/.test(a.code)) return a.code.includes(`-${prefix}-`);
    return a.code.startsWith(prefix) && /-DEBATS-SEANCE$/.test(a.code);
  });
  const last = sittings[sittings.length - 1];
  return last ? readingOf(last.code) : null;
}

/** Whether the chamber of the vote has ruled on the whole text in that reading. */
function decisionSentence(acts: FlatAct[], reading: Exclude<Reading, { kind: "cmp" }>): string {
  const decisions = acts.filter((a) => {
    if (!/-DEBATS-DEC$/.test(a.code)) return false;
    const r = readingOf(a.code);
    return r !== null && sameReading(r, reading);
  });
  const who = reading.chamber === "AN" ? "L'Assemblée" : "Le Sénat";
  const lecture = readingPhrase(reading).replace(/ (à l'Assemblée|au Sénat)$/, "");
  if (decisions.length === 0) {
    // A missing decision act proves nothing about the vote itself: say only what the data hold.
    return `Aucune décision ${reading.chamber === "AN" ? "de l'Assemblée" : "du Sénat"} sur l'ensemble du texte ${lecture} n'est enregistrée dans les données à ce jour.`;
  }
  const day = maxDay(decisions.map((d) => d.day));
  return day
    ? `${who} s'est prononcé${reading.chamber === "AN" ? "e" : ""} sur l'ensemble du texte ${lecture} le ${formatDay(day)}.`
    : `${who} s'est prononcé${reading.chamber === "AN" ? "e" : ""} sur l'ensemble du texte ${lecture}.`;
}

/**
 * Line under the dossier title: the kind of text, then its authors for a member's bill. The number
 * prefix is set by the sync from the AN procedure (« PJL », « PPL »). No group is named: the only
 * one on record is the author's current affiliation, not the one at filing.
 */
export function dossierKindLine(
  number: string | null,
  authors: { fullName: string }[]
): string | null {
  if (number?.startsWith("PJL")) return "Projet de loi";
  if (!number?.startsWith("PPL")) return null;
  if (authors.length === 0) return "Proposition de loi";
  const names = authors.slice(0, 2).map((a) => a.fullName);
  const rest = authors.length - names.length;
  const list =
    rest > 0
      ? `${names.join(", ")} et ${rest} ${rest > 1 ? "autres" : "autre"}`
      : names.join(" et ");
  return `Proposition de loi de ${list}`;
}
