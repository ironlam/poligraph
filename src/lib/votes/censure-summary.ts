/**
 * Summary of a motion de censure, written by a fixed template from the official figures. No model
 * is involved: the AN records only the votes for a motion, so a prompt fed "Contre: 0,
 * Abstention: 0" produced "rejetée à l'unanimité", "aucun député n'a voté pour" or votes against
 * that never existed (read on production on 2026-12-15, motions of 2022 to 2026).
 *
 * Pure: the generation service feeds it rows, the tests feed it literals. The first line stands
 * alone, since the scrutin page uses it as its meta description.
 */

import { formatDate } from "@/lib/utils";
import {
  censureArticle,
  requiredMajority,
  seatsFilled,
  type CensureArticle,
} from "@/lib/votes/motions-de-censure";

export interface CensureSummaryInput {
  /** Official AN title, as published. */
  title: string;
  votingDate: Date;
  result: "ADOPTED" | "REJECTED";
  votesFor: number;
  /** Members of each group counted by the AN on this scrutin; empty when not imported yet. */
  memberCounts: Array<number | null>;
  /** Name of the government in office on the day, as stored ("Gouvernement Michel Barnier"). */
  governmentName: string | null;
}

/**
 * The signatories as the AN names them in the title: "M. Boris Vallaud et 60 députés". `null` when
 * the title does not follow the usual wording, so the sentence is left out rather than guessed.
 */
export function censureAuthors(title: string): string | null {
  const match = /de\s+la\s+Constitution\s*,?\s+par\s+(.+?)\s*\.?\s*$/i.exec(title);
  return match ? match[1]! : null;
}

/**
 * True for a summary written by `buildCensureSummary`. The scrutin page promotes such a summary to
 * its meta description; a summary the model wrote before the template must not be.
 */
export function isCensureTemplateSummary(summary: string | null | undefined): boolean {
  return /^Motion de censure (?:adoptée|rejetée) à l'Assemblée nationale le /.test(summary ?? "");
}

function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString("fr-FR")} ${n > 1 ? many : one}`;
}

function headline(input: CensureSummaryInput): string {
  const outcome = input.result === "ADOPTED" ? "adoptée" : "rejetée";
  const head = `Motion de censure ${outcome} à l'Assemblée nationale le ${formatDate(input.votingDate)}`;
  const votes = plural(input.votesFor, "voix pour", "voix pour");
  const required = requiredMajority(input.memberCounts);
  const seats = seatsFilled(input.memberCounts);
  if (required == null || seats == null) return `${head} : ${votes}.`;
  return `${head} : ${votes}, ${plural(required, "requise", "requises")} (majorité absolue des ${seats.toLocaleString("fr-FR")} députés).`;
}

const ARTICLE_BASIS: Record<CensureArticle, string> = {
  "49-2": "à l'initiative de députés (article 49, alinéa 2, de la Constitution)",
  "49-3":
    "en réponse à l'engagement de la responsabilité du gouvernement sur un texte (article 49, alinéa 3, de la Constitution)",
};

function origin(title: string): string | null {
  const authors = censureAuthors(title);
  const article = censureArticle(title);
  const parts: string[] = [];
  if (authors) parts.push(`par ${authors}`);
  if (article) parts.push(ARTICLE_BASIS[article]);
  if (parts.length === 0) return null;
  return `Elle a été déposée ${parts.join(", ")}.`;
}

function consequence(input: CensureSummaryInput): string {
  let government = "Le gouvernement";
  // "Gouvernement Michel Barnier" reads as a common noun inside a sentence.
  if (input.governmentName) {
    government = `Le ${input.governmentName.charAt(0).toLowerCase()}${input.governmentName.slice(1)}`;
  }
  if (input.result === "ADOPTED") {
    return `${government} est renversé : le Premier ministre doit remettre sa démission au président de la République (article 50 de la Constitution).`;
  }
  return `${government} reste en fonction.`;
}

export function buildCensureSummary(input: CensureSummaryInput): string {
  const details = [
    origin(input.title),
    "Seules les voix favorables à la censure sont décomptées : ce scrutin ne comporte ni vote contre ni abstention.",
    consequence(input),
  ].filter((sentence): sentence is string => sentence !== null);
  return `${headline(input)}\n\n${details.join(" ")}`;
}
