import type { BudgetData, BudgetDecision } from "@/lib/data/budget";
import type { BudgetCandidate } from "@/lib/data/budget-candidates";
import {
  BUDGET_FORECASTS,
  PUBLIC_DEBT,
  PUBLIC_DEBT_COMPONENTS,
  PUBLIC_DEBT_RATIO,
  PUBLIC_DEBT_TOTAL,
} from "@/config/finances-publiques";
import { GLOSSAIRE_PARLEMENT } from "@/config/glossaire-parlement";
import { CHAMBER_LABELS, VOTING_RESULT_LABELS } from "@/config/labels";
import { BUDGET_TEXTE_LABELS, budgetEtapeLabel } from "@/lib/budget/textes";
import { formatDate } from "@/lib/utils";

/** Title, description and derived values of the budget and debt page: counts and dates only. */

export function allDecisions(data: BudgetData): BudgetDecision[] {
  return data.textes.flatMap((t) => t.decisions);
}

export function decisionCountLabel(n: number): string {
  return `${n.toLocaleString("fr-FR")} ${n > 1 ? "votes structurants" : "vote structurant"}`;
}

export function pageTitle(year: number): string {
  return `Budget ${year} : qui a voté quoi, et où en est la dette publique`;
}

/** The searched question first: a result page cuts a description near 155 characters. */
export function pageDescription(data: BudgetData): string {
  const votes =
    data.total > 0
      ? `Qui a voté quoi sur le budget ${data.year} : ${decisionCountLabel(data.total)} à l'Assemblée nationale et au Sénat`
      : `Les votes du budget ${data.year} à l'Assemblée nationale et au Sénat`;
  return `${votes}, les votes des candidats à la présidentielle 2027 et la dette publique (${PUBLIC_DEBT.value} ${PUBLIC_DEBT.period.toLowerCase()} selon l'Insee).`;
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
  return `${head}, ${VOTING_RESULT_LABELS[d.result].toLowerCase()} (${d.votesFor.toLocaleString("fr-FR")} pour, ${d.votesAgainst.toLocaleString("fr-FR")} contre).`;
}

function decisionSentence(d: BudgetDecision, year: number): string {
  return `${BUDGET_TEXTE_LABELS[d.texte]} ${year} : ${stepSentence(d)}`;
}

/**
 * Where each text stands, from the base only: the dossier status when it says the text was
 * adopted, otherwise the last structuring vote recorded. EN_COURS does not prove the text is not
 * adopted (the dossier sync keeps it after a definitive reading, until promulgation), so that
 * branch states the step and nothing else. Null when the base holds nothing yet.
 */
function adoptionAnswer(data: BudgetData): string | null {
  const sentences: string[] = [];
  for (const t of data.textes) {
    const label = `${BUDGET_TEXTE_LABELS[t.texte]} ${data.year}`;
    const status = t.dossier?.status;
    const last = t.decisions.at(-1);
    if (status === "ADOPTE") {
      sentences.push(`${label} : adopté définitivement.`);
    } else if (status === "CONSEIL_CONSTITUTIONNEL") {
      sentences.push(
        `${label} : adopté par le Parlement, en attente de la décision du Conseil constitutionnel.`
      );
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
    return last ? [decisionSentence(last, data.year)] : [];
  });
  if (lastVotes.length > 0) {
    faq.push({
      question: `Où en est le vote du budget ${data.year} ?`,
      answer: `Dernier vote structurant enregistré pour chaque texte. ${lastVotes.join(" ")} Un vote dans une chambre ne vaut pas adoption définitive.`,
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
