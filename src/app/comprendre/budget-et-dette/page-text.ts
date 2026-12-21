import type { BudgetData, BudgetDecision, BudgetTexteData } from "@/lib/data/budget";
import type { BudgetCandidate } from "@/lib/data/budget-candidates";
import {
  BUDGET_FORECASTS,
  PUBLIC_DEBT,
  PUBLIC_DEBT_COMPONENTS,
  PUBLIC_DEBT_RATIO,
  PUBLIC_DEBT_TOTAL,
} from "@/config/finances-publiques";
import { officialBudgetAdoption } from "@/config/budget-adoptions";
import { GLOSSAIRE_PARLEMENT } from "@/config/glossaire-parlement";
import { CHAMBER_LABELS, VOTING_RESULT_LABELS } from "@/config/labels";
import {
  BUDGET_TEXTE_LABELS,
  budgetEtapeLabel,
  classifyBudgetDossier,
  isDefinitiveReadingEngagement,
  textRejectedByMotion,
} from "@/lib/budget/textes";
import { formatDate } from "@/lib/utils";
import { decisionOutcome } from "@/lib/legislation/constitutional-decision";

/** Title, description and derived values of the budget and debt page: counts and dates only. */

export function allDecisions(data: BudgetData): BudgetDecision[] {
  return data.textes.flatMap((t) => t.decisions);
}

export function decisionCountLabel(n: number): string {
  return `${n.toLocaleString("fr-FR")} ${n > 1 ? "votes structurants" : "vote structurant"}`;
}

/**
 * Day a text was adopted without a vote of the Assemblée: its last recorded step is a censure
 * motion answering an engagement of the Government's responsibility on the definitive reading of
 * that same text, and every motion answering that engagement was rejected (Constitution, article
 * 49, alinéa 3). Null in every other case, and for a motion whose engagement the base does not
 * hold: nothing is inferred from the calendar or from the other chamber's votes.
 *
 * The base does not say how many motions answered the engagement, so it is never read alone: the
 * Assemblée's announcement of the adoption must be recorded for this text, and the base must hold
 * exactly the motions it counts. One motion synced out of two concludes nothing.
 */
export function adoptedWithoutVoteOn(texte: BudgetTexteData, year: number): Date | null {
  const official = officialBudgetAdoption(texte.texte, year);
  if (!official) return null;
  const last = texte.decisions.at(-1);
  if (!last || last.etape !== "CENSURE_49_3") return null;
  const engagement = last.engagementTitle;
  if (!isDefinitiveReadingEngagement(engagement)) return null;
  const named = classifyBudgetDossier(engagement);
  if (named?.texte !== texte.texte || named.year !== year) return null;
  const motions = texte.decisions.filter(
    (d) => d.etape === "CENSURE_49_3" && d.engagementTitle === engagement
  );
  if (motions.length !== official.censureMotions) return null;
  return motions.every((m) => m.result === "REJECTED") ? last.votingDate : null;
}

/**
 * The dossier badge is left out when it would contradict the sentence under it: the dossier sync
 * keeps "En discussion" between a definitive reading and the promulgation, while the 49-3 reading
 * above already proves the adoption. The status in the base is not touched.
 */
export function showsDossierBadge(texte: BudgetTexteData, year: number): boolean {
  const status = texte.dossier?.status;
  if (!status) return false;
  if (status === "ADOPTE" || status === "CONSEIL_CONSTITUTIONNEL") return true;
  return adoptedWithoutVoteOn(texte, year) === null;
}

/**
 * The Assemblée's announcements the page relies on when it states an adoption without a vote,
 * for its list of sources: a reader can check the evidence the statement requires. Empty while no
 * text is stated adopted that way.
 */
export function adoptionSources(data: BudgetData): Array<{ label: string; url: string }> {
  return data.textes.flatMap((t) => {
    const sources: Array<{ label: string; url: string }> = [];
    const official = officialBudgetAdoption(t.texte, data.year);
    if (official && adoptedWithoutVoteOn(t, data.year) !== null) {
      sources.push({ label: official.source.label, url: official.source.url });
    }
    const decision = t.dossier?.constitutionalDecision;
    if (decision?.url) {
      sources.push({
        label: `Conseil constitutionnel : décision${decision.reference ? ` n° ${decision.reference}` : ""} (${BUDGET_TEXTE_LABELS[t.texte]} ${data.year})`,
        url: decision.url,
      });
    }
    return sources;
  });
}

/**
 * The Conseil constitutionnel's decision on a text, as the end of a sentence, once the AN records
 * it. A text judged non conforme is not promulgated; any other decision leaves the promulgation.
 */
function decisionStatus(texte: BudgetTexteData): string | null {
  const decision = texte.dossier?.constitutionalDecision;
  if (!decision) return null;
  const on = decision.date ? ` le ${formatDate(decision.date)}` : "";
  const reference = decision.reference ? ` (décision n° ${decision.reference})` : "";
  if (decision.code === "TCD04") {
    return `adopté par le Parlement, puis jugé non conforme à la Constitution par le Conseil constitutionnel${on}${reference} : il ne peut pas être promulgué.`;
  }
  const judged = `${on ? `${on.trim()}, ` : ""}le Conseil constitutionnel l'a jugé ${decisionOutcome(decision)}${reference}`;
  return texte.dossier?.status === "ADOPTE"
    ? `adopté définitivement ; ${judged}.`
    : `adopté par le Parlement ; ${judged}. Il lui reste à être promulgué.`;
}

/**
 * What the base proves about the adoption of one text, as the end of a sentence, or null when it
 * only holds votes. The dossier status comes first; it stays EN_COURS between the definitive
 * reading and the promulgation, which is when the 49-3 reading above answers.
 */
export function adoptionStatus(texte: BudgetTexteData, year: number): string | null {
  const decided = decisionStatus(texte);
  if (decided) return decided;
  const status = texte.dossier?.status;
  if (status === "ADOPTE") return "adopté définitivement.";
  if (status === "CONSEIL_CONSTITUTIONNEL") {
    return "adopté par le Parlement, en attente de la décision du Conseil constitutionnel.";
  }
  const day = adoptedWithoutVoteOn(texte, year);
  if (!day) return null;
  const engagement = texte.decisions.at(-1)?.engagementTitle;
  const motions = texte.decisions.filter((d) => d.engagementTitle === engagement).length;
  // The Conseil constitutionnel is named as a possible step, not as a referral: the base holds
  // no referral, and one is not automatic for these two texts.
  return `considéré comme adopté définitivement le ${formatDate(day)}, sans vote de l'Assemblée nationale (article 49.3 de la Constitution), après le rejet ${motions > 1 ? `des ${motions} motions de censure` : "de la motion de censure"}. Il lui reste à être promulgué, après le contrôle du Conseil constitutionnel s'il est saisi.`;
}

function everyTextAdopted(data: BudgetData): boolean {
  return data.textes.length > 0 && data.textes.every((t) => adoptionStatus(t, data.year) !== null);
}

/** "adopté" enters the title only when the base proves it for both texts. */
export function pageTitle(data: BudgetData): string {
  return `Budget ${data.year}${everyTextAdopted(data) ? " adopté" : ""} : qui a voté quoi, et où en est la dette publique`;
}

/**
 * The searched question first: a result page cuts a description near 155 characters. Once both
 * texts are adopted, that is the answer to "le budget a-t-il été voté", so it opens the text.
 */
export function pageDescription(data: BudgetData): string {
  const votes =
    data.total > 0
      ? `Qui a voté quoi sur le budget ${data.year} : ${decisionCountLabel(data.total)} à l'Assemblée nationale et au Sénat`
      : `Les votes du budget ${data.year} à l'Assemblée nationale et au Sénat`;
  const rest = `${votes}, les votes des candidats à la présidentielle 2027 et la dette publique (${PUBLIC_DEBT.value} ${PUBLIC_DEBT.period.toLowerCase()} selon l'Insee).`;
  if (!everyTextAdopted(data)) return rest;
  const days = data.textes.flatMap((t) => {
    const day = adoptedWithoutVoteOn(t, data.year);
    return day ? [day.getTime()] : [];
  });
  const lead =
    days.length === data.textes.length
      ? `Le budget ${data.year} est considéré comme adopté depuis le ${formatDate(new Date(Math.max(...days)))}, sans vote de l'Assemblée nationale (49.3).`
      : `Le budget ${data.year} est adopté.`;
  return `${lead} ${rest}`;
}

/** Share of each sub-sector in the total, in percent, for the bar and its legend. */
export function debtShares(): Array<{ id: string; share: number }> {
  return PUBLIC_DEBT_COMPONENTS.map((c) => ({
    id: c.id,
    share: (c.amount / PUBLIC_DEBT_TOTAL) * 100,
  }));
}

export function formatBillions(amount: number): string {
  return `${amount.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Md€`;
}

export function formatShare(share: number): string {
  return `${share.toLocaleString("fr-FR", { maximumFractionDigits: 0 })} %`;
}

export function formatIsoDate(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export interface FaqEntry {
  question: string;
  answer: string;
}

function definition(id: string): string {
  return GLOSSAIRE_PARLEMENT.find((t) => t.id === id)?.definition ?? "";
}

/**
 * Définition du glossaire précédée du terme qu'elle définit, pour une réponse lisible hors de la
 * page : « Le déficit public : écart entre… ».
 */
function termDefinition(term: string, id: string): string {
  const text = definition(id);
  if (!text) return "";
  return `${term} : ${text.charAt(0).toLowerCase()}${text.slice(1)}`;
}

/** The step, chamber, date and outcome of a vote, without the text it belongs to. */
function stepSentence(d: BudgetDecision): string {
  const head = `${budgetEtapeLabel(d).toLowerCase()}, ${CHAMBER_LABELS[d.chamber]}, ${formatDate(d.votingDate)}`;
  // A censure motion only records the votes for it: "0 contre" would read as a count.
  if (d.etape === "CENSURE_49_3") {
    return `${head}, motion ${d.result === "ADOPTED" ? "adoptée" : "rejetée"} (${d.votesFor.toLocaleString("fr-FR")} voix pour).`;
  }
  const counts = `(${d.votesFor.toLocaleString("fr-FR")} pour, ${d.votesAgainst.toLocaleString("fr-FR")} contre)`;
  // "Adopté" on a question préalable would read as the text being adopted: it is the motion
  // that passed, and the text that fell.
  if (d.etape === "MOTION") {
    const rejected = textRejectedByMotion(d);
    return `${head}, motion ${d.result === "ADOPTED" ? "adoptée" : "rejetée"}${rejected ? `, ${rejected}` : ""} ${counts}.`;
  }
  return `${head}, ${VOTING_RESULT_LABELS[d.result].toLowerCase()} ${counts}.`;
}

function decisionSentence(d: BudgetDecision, year: number): string {
  return `${BUDGET_TEXTE_LABELS[d.texte]} ${year} : ${stepSentence(d)}`;
}

/**
 * Where each text stands, from the base only: what `adoptionStatus` proves, otherwise the last
 * structuring vote recorded. EN_COURS does not prove the text is not adopted (the dossier sync
 * keeps it after a definitive reading, until promulgation), so that branch states the step and
 * nothing else. Null when the base holds nothing yet.
 */
function adoptionAnswer(data: BudgetData): string | null {
  const sentences: string[] = [];
  for (const t of data.textes) {
    const label = `${BUDGET_TEXTE_LABELS[t.texte]} ${data.year}`;
    const status = adoptionStatus(t, data.year);
    const last = t.decisions.at(-1);
    if (status) {
      sentences.push(`${label} : ${status}`);
    } else if (last) {
      sentences.push(`${label} : dernière étape enregistrée, ${stepSentence(last)}`);
    }
  }
  return sentences.length > 0 ? sentences.join(" ") : null;
}

/**
 * The questions the page answers in one or two sentences each, shown on the page and repeated in
 * its structured data. Every answer is assembled from the figures of the config, the definitions of
 * the glossary and the votes read from the base: a question whose data is missing is left out.
 */
export function budgetFaq(data: BudgetData, candidates: BudgetCandidate[]): FaqEntry[] {
  const faq: FaqEntry[] = [];

  const adoption = adoptionAnswer(data);
  if (adoption) {
    faq.push({ question: `Le budget ${data.year} a-t-il été adopté ?`, answer: adoption });
  }

  const etat = PUBLIC_DEBT_COMPONENTS.find((c) => c.id === "etat");

  faq.push({
    question: "Quel est le montant de la dette publique de la France ?",
    answer:
      `La dette publique de la France s'élève à ${PUBLIC_DEBT.value}, soit ${PUBLIC_DEBT_RATIO.value}, ${PUBLIC_DEBT.period.toLowerCase()}, selon l'Insee (publication du ${formatIsoDate(PUBLIC_DEBT.source.publishedOn)}).` +
      (etat
        ? ` L'État en porte ${formatBillions(etat.amount)}, soit ${formatShare((etat.amount / PUBLIC_DEBT_TOTAL) * 100)}.`
        : ""),
  });

  const deficit = BUDGET_FORECASTS.find((f) => f.id === `deficit-${data.year}`);
  faq.push({
    question: "Quelle est la différence entre la dette et le déficit ?",
    answer:
      `${termDefinition("Le déficit public", "deficit-public")} ${termDefinition("La dette publique", "dette-publique")}` +
      (deficit
        ? ` Pour ${data.year}, le Gouvernement prévoit un déficit public de ${deficit.value} : c'est une prévision, pas un résultat.`
        : ""),
  });

  faq.push({
    question: "Qui vote le budget de la France ?",
    answer:
      "Le Parlement. Chaque automne, le Gouvernement dépose deux textes : le projet de loi de finances, qui porte sur le budget de l'État, et le projet de loi de financement de la sécurité sociale. L'Assemblée nationale les examine en premier, puis le Sénat. La Constitution donne au Parlement 70 jours pour se prononcer sur le premier (article 47) et 50 jours sur le second (article 47-1).",
  });

  faq.push({
    question: "Que se passe-t-il si une chambre rejette le budget ?",
    answer:
      "Le texte poursuit son parcours : un vote dans une chambre n'est pas une loi. Le budget est adopté par un vote définitif du Parlement, ou sans vote de l'Assemblée nationale lorsque le Gouvernement engage sa responsabilité sur le texte (article 49.3 de la Constitution) et qu'aucune motion de censure n'est adoptée. Il est ensuite promulgué. Si le Parlement ne s'est pas prononcé dans le délai fixé par la Constitution, le Gouvernement peut mettre en vigueur les dispositions du projet par ordonnance.",
  });

  const lastVotes = data.textes.flatMap((t) => {
    const last = t.decisions.at(-1);
    if (!last) return [];
    const adopted = adoptedWithoutVoteOn(t, data.year)
      ? " Ce rejet vaut adoption définitive du texte, sans vote de l'Assemblée nationale."
      : "";
    return [`${decisionSentence(last, data.year)}${adopted}`];
  });
  if (lastVotes.length > 0) {
    // The reminder would contradict the answer above once both texts are adopted.
    const reminder = everyTextAdopted(data)
      ? ""
      : " Un vote dans une chambre ne vaut pas adoption définitive.";
    faq.push({
      question: `Où en est le vote du budget ${data.year} ?`,
      answer: `Dernier vote structurant enregistré pour chaque texte. ${lastVotes.join(" ")}${reminder}`,
    });
  }

  const voters = candidates.filter((c) => c.votes.length > 0);
  if (voters.length > 0) {
    faq.push({
      question: `Quels candidats à la présidentielle 2027 ont pu voter sur le budget ${data.year} ?`,
      answer: `Parmi les candidatures déclarées, ${voters.length > 1 ? `${voters.length} personnes siégeaient` : "une personne siégeait"} à l'Assemblée nationale ou au Sénat lors de ces votes : ${voters.map((c) => c.name).join(", ")}. Le vote de chacune figure sur cette page, tel que sa chambre l'a enregistré.`,
    });
  }

  return faq;
}
