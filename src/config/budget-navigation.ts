export const BUDGET_PATH = "/budget-et-dette";
export const BUDGET_SECTIONS = [
  { path: BUDGET_PATH, label: "Vue d’ensemble" },
  { path: BUDGET_PATH + "/depenses-etat", label: "Dépenses de l’État" },
  { path: BUDGET_PATH + "/budgets-locaux", label: "Budgets locaux" },
  { path: BUDGET_PATH + "/achats-et-frais", label: "Achats et frais de mandat" },
  { path: BUDGET_PATH + "/dette-publique", label: "Dette publique" },
  { path: BUDGET_PATH + "/classements", label: "Classements" },
  { path: BUDGET_PATH + "/subventions", label: "Subventions" },
  { path: BUDGET_PATH + "/organismes-et-rapports", label: "Organismes et rapports" },
  { path: BUDGET_PATH + "/points-de-vigilance", label: "Points de vigilance" },
] as const;
