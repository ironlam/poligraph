import { z } from "zod";

export const courtOrigin = "https://www.ccomptes.fr";
export const publicationSource = z
  .string()
  .regex(/^https:\/\/www\.ccomptes\.fr\/fr\/publications\/[a-z0-9-]+$/);
const evidenceSource = z
  .string()
  .regex(/^https:\/\/www\.ccomptes\.fr\/(?:fr\/publications\/|sites\/default\/files\/)/);
export const courtNotice = z.object({
  url: publicationSource,
  title: z.string().min(1),
  publisher: z.string().min(1),
  date: z.iso.date(),
  checked: z.iso.date(),
  kind: z.enum(["Arrêt", "Avis budgétaire", "Observations définitives", "Autre publication"]),
  body: z.string().min(1),
  services: z.array(z.string().min(1)).default([]),
  needsReview: z.boolean().default(false),
  recommendations: z.array(z.string()),
  findings: z.array(
    z.object({
      type: z.enum(["Préjudice estimé", "Préjudice chiffré", "Déficit constaté"]),
      euros: z.number().positive(),
      evidence: evidenceSource,
      detail: z.string().min(1),
    })
  ),
  response: evidenceSource.nullable(),
  documents: z.array(evidenceSource),
});
export const registerSchema = z.object({
  asOf: z.iso.date(),
  archive: z.object({ nextPage: z.int().min(3), checked: z.iso.date() }).optional(),
  pending: z.array(publicationSource),
  unavailableFeeds: z.array(z.int()),
  notices: z.array(courtNotice).min(1),
});
export type CourtNotice = z.infer<typeof courtNotice>;
export type CourtRegister = z.infer<typeof registerSchema>;

export function institutionType(title: string) {
  if (/^(?:contrôle coordonné de la )?(?:commune|ville)\s/i.test(title)) return "Communes";
  if (/^(?:conseil départemental|département|région|conseil régional)\s/i.test(title))
    return "Départements et régions";
  if (/^(?:communauté|métropole|syndicat)\s/i.test(title)) return "Intercommunalités et syndicats";
  if (/^(?:ministère|direction générale|préfecture)\s/i.test(title)) return "Services de l’État";
  if (
    /^(?:établissement|centre hospitalier|collège|lycée|école nationale|université)\s/i.test(title)
  )
    return "Établissements";
  if (/^(?:association|société)\s/i.test(title)) return "Associations et sociétés";
  return "Autres périmètres";
}

// Discovery facets use the publication title and the displayed, sourced findings.
const topics = [
  ["Achats et marchés publics", /\bachats?\b|commande publique|march[eé]s? publics?|prestataire/iu],
  ["Aides et subventions", /subventions?|aides? financi[eè]res?|financements? europ[eé]ens?/iu],
  [
    "Frais et rémunérations",
    /frais de (?:mission|d[eé]placement)|r[eé]mun[eé]rations?|indemnit[eé]s?/iu,
  ],
  [
    "Paiements et recouvrement",
    /paiements?|r[eè]glement|int[eé]r[eê]ts moratoires|redevances?|recouvrement/iu,
  ],
  [
    "Gestion et contrôle interne",
    /gouvernance|contr[oô]les? (?:internes?|sur pi[eè]ces)|transparence financi[eè]re/iu,
  ],
  [
    "Budget et équilibre financier",
    /d[eé]ficit|[eé]quilibre (?:budg[eé]taire|financier)|compte administratif/iu,
  ],
] as const;
export function noticeTopics(notice: CourtNotice) {
  const text = [
    notice.title,
    ...notice.recommendations,
    ...notice.findings.map((f) => f.detail),
  ].join(" ");
  return topics.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
}
