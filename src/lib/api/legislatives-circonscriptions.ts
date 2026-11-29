import { parse } from "csv-parse/sync";
import { httpClient } from "@/lib/api/http-client";

/**
 * Final results by constituency of the 2024 legislative election (ministry of the Interior,
 * data.gouv.fr, Licence Ouverte 2.0). Read for one thing only: the aggregated elections dataset
 * leaves `code_circonscription` empty for every station of this election, and a candidate is
 * attached to a constituency through this file (department, panel, name).
 */

const BASE =
  "https://static.data.gouv.fr/resources/elections-legislatives-des-30-juin-et-7-juillet-2024";

export const LEGISLATIVES_2024_CIRCONSCRIPTIONS = {
  1: `${BASE}-resultats-definitifs-du-1er-tour/20240710-171413/resultats-definitifs-par-circonscriptions-legislatives.csv`,
  2: `${BASE}-resultats-definitifs-du-2nd-tour/20240710-170728/resultats-definitifs-par-circonscription.csv`,
} as const;

export interface CandidatCirconscription {
  /** Two characters at least, as the aggregated dataset writes it: "01", "2A", "971", "ZZ". */
  codeDepartement: string;
  /** As the candidacies already stored write it: "01-0101", "2A-2A01", "971-97101". */
  constituencyCode: string;
  /** "1ère circonscription (Ain)". */
  constituencyName: string;
  noPanneau: number;
  nom: string;
  prenom: string;
  nuance: string | null;
}

/** One line per constituency, the candidates side by side in numbered columns. */
export function parseCirconscriptions(csv: string): CandidatCirconscription[] {
  const lignes = parse(csv, {
    columns: true,
    delimiter: ";",
    bom: true,
    skip_empty_lines: true,
    relax_column_count: true,
  }) as Array<Record<string, string>>;
  const candidats: CandidatCirconscription[] = [];
  for (const l of lignes) {
    const departement = (l["Code département"] ?? "").trim().padStart(2, "0");
    const circonscription = (l["Code circonscription législative"] ?? "").trim();
    if (!departement || !circonscription)
      throw new Error("Ligne sans département ni circonscription");
    const constituencyCode = `${departement}-${circonscription.padStart(4, "0")}`;
    const constituencyName = `${l["Libellé circonscription législative"]} (${l["Libellé département"]})`;
    for (let i = 1; l[`Nom candidat ${i}`]; i++) {
      candidats.push({
        codeDepartement: departement,
        constituencyCode,
        constituencyName,
        noPanneau: Number(l[`Numéro de panneau ${i}`]),
        nom: l[`Nom candidat ${i}`]!.trim(),
        prenom: (l[`Prénom candidat ${i}`] ?? "").trim(),
        nuance: l[`Nuance candidat ${i}`]?.trim() || null,
      });
    }
  }
  return candidats;
}

export async function fetchCirconscriptions(tour: 1 | 2): Promise<CandidatCirconscription[]> {
  const { data } = await httpClient.getText(LEGISLATIVES_2024_CIRCONSCRIPTIONS[tour]);
  return parseCirconscriptions(data);
}
