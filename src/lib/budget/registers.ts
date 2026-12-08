import type { BudgetEdition } from "./edition";
import lyon from "@/data/budget/lyon-representation.json";
import paris from "@/data/budget/paris-deplacements.json";

const archives = [
  {
    code: "69123",
    official: "Grégory Doucet",
    title: "Frais de représentation du maire · 2020 au 22 mai 2025",
    source: "https://madada.fr/request/note_de_frais_realisee_par_le_ma#incoming-11863",
    evidence: {
      url: "https://madada.fr/request/note_de_frais_realisee_par_le_ma/response/11863/attach/4/CADA%20notes%20maire.zip?cookie_passthrough=1",
      label: "Lyon · tableau et justificatifs fournis par la mairie (ZIP)",
      description:
        "Chaque ligne correspond à un remboursement, daté du mandatement. La mairie indique qu’aucun remboursement n’a eu lieu en 2022.",
    },
    entries: lyon,
  },
  {
    code: "75056",
    official: "Anne Hidalgo",
    title: "Déplacements de la maire · 21 juillet 2020 au 31 décembre 2023",
    source: "https://madada.fr/request/demande_de_communication_des_not_709#incoming-9973",
    evidence: {
      url: "https://madada.fr/request/demande_de_communication_des_not_709/response/9973/attach/4/Frais%20de%20d%20placements%20Maire%20de%20Paris%20Juillet%202020%20D%20c%202023.pdf",
      label: "Paris · relevé des déplacements fourni par la Ville (PDF)",
      description:
        "Chaque ligne reprend le coût total du déplacement (transport et hébergement), à la date du départ. Le PDF ne contient pas les factures individuelles.",
    },
    entries: paris,
  },
];

type Register = BudgetEdition["expenses"][number] & {
  evidence?: { url: string; label: string; description: string };
};

export function expenseRegisters(data: BudgetEdition): Register[] {
  return [
    ...data.expenses,
    ...archives.map(({ entries, official, ...register }) => ({
      ...register,
      rows: entries.map(({ date, title, cents }) => ({
        date,
        title,
        amount: cents / 100,
        official,
        receipt: null,
        noteAmount: null,
      })),
    })),
  ];
}
