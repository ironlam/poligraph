import type { FichePortail } from "@/config/veille-portails";
import type { VeilleBrouillon } from "@/lib/territoires/veille";

/**
 * From the rows of an open-data portal to draft events (Territoires v2, D27). Pure. Two facts
 * only, both dated by the portal: the council sat in plenary session, and it adopted its initial
 * budget. Nothing of what was said, voted or spent, and nobody named.
 */

const JOUR = /^\d{4}-\d{2}-\d{2}/;
const BUDGET = /^budget primitif\b[^0-9]{0,40}(20\d{2})\b/i;

/** Rows of the plenary sessions held since `depuis` (YYYY-MM-DD), newest first. */
export function requetePortail(fiche: FichePortail, depuis: string, offset = 0): string {
  const { date, objet } = fiche.champs;
  const url = new URL(
    `https://${fiche.portail}/api/explore/v2.1/catalog/datasets/${fiche.jeu}/records`
  );
  url.searchParams.set("select", `${date},${objet}`);
  url.searchParams.set(
    "where",
    `${fiche.seance.champ}="${fiche.seance.valeur}" and ${date}>=date'${depuis}'`
  );
  url.searchParams.set("order_by", `${date} desc`);
  url.searchParams.set("limit", "100");
  url.searchParams.set("offset", String(offset));
  return url.href;
}

/** The dataset, filtered on one day: the page a person opens to check the fact. */
export function lienDuJour(fiche: FichePortail, jour: string): string {
  return `https://${fiche.portail}/explore/dataset/${fiche.jeu}/table/?q=${fiche.champs.date}:${jour}`;
}

const veille = (jour: string) =>
  new Date(Date.parse(`${jour}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/**
 * Draft events of one sheet. A session over consecutive days is one event, dated on its first
 * day. A budget is one event per financial year, dated on the first day a row names it.
 */
export function evenementsDuPortail(
  fiche: FichePortail,
  lignes: ReadonlyArray<Record<string, unknown>>,
  aujourdhui: string
): VeilleBrouillon[] {
  const [territoryType, territoryCode = ""] = fiche.territoire.split(":") as [
    "REG" | "DEP",
    string,
  ];
  const parJour = new Map<string, string[]>();
  for (const ligne of lignes) {
    const date = ligne[fiche.champs.date];
    const objet = ligne[fiche.champs.objet];
    if (typeof date !== "string" || !JOUR.test(date)) continue;
    const jour = date.slice(0, 10);
    if (jour > aujourdhui) continue;
    const objets = parJour.get(jour) ?? [];
    if (typeof objet === "string") objets.push(objet.trim());
    parJour.set(jour, objets);
  }

  const base = (jour: string) => ({
    territoryType,
    territoryCode,
    occurredOn: jour,
    sourceUrl: lienDuJour(fiche, jour),
    sourceLabel: fiche.sourceLabel,
  });

  const jours = [...parJour.keys()].sort();
  const seances = new Set(jours.filter((j) => parJour.get(j)!.length >= (fiche.seuil ?? 1)));
  const evenements: VeilleBrouillon[] = [];
  for (const jour of seances) {
    if (seances.has(veille(jour))) continue;
    evenements.push({ ...base(jour), evenement: { type: "SEANCE_CONSEIL" } });
  }

  const exercices = new Set<number>();
  for (const jour of jours) {
    for (const objet of parJour.get(jour)!) {
      const exercice = Number(BUDGET.exec(objet)?.[1]);
      if (!exercice || exercices.has(exercice)) continue;
      exercices.add(exercice);
      evenements.push({ ...base(jour), evenement: { type: "BUDGET_ADOPTE", exercice } });
    }
  }
  return evenements;
}
