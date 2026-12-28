import { z } from "zod";
import { getRegionForDepartment } from "@/config/regions";

/**
 * Official contact details of a town hall, a departmental council or a regional council, as their
 * sheet of the Annuaire de l'administration (DILA, Licence Ouverte) gives them. Pure: from a row
 * of the directory to the sheet that is stored and shown. Nothing is completed or guessed: a field
 * the directory does not give, or gives in a shape that is not the expected one, stays empty.
 */

export const ANNUAIRE_HOTE = "lannuaire.service-public.gouv.fr";

/** Territory levels that have a sheet. Same codes as `RepereTerritoryType`. */
export type CoordonneesNiveau = "COM" | "DEP" | "REG";

const texte = (max: number) => z.string().trim().min(1).max(max);
const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;

const adresseSchema = z.object({
  lignes: z.array(texte(120)).max(4),
  codePostal: z.string().regex(/^\d{5}$/),
  commune: texte(80),
});

const plageSchema = z.object({
  du: texte(10),
  au: texte(10),
  /** Opening and closing times of the day, "HH:MM", two ranges at most. */
  heures: z
    .array(z.tuple([z.string().regex(HEURE), z.string().regex(HEURE)]))
    .min(1)
    .max(2),
});

/** The sheet as stored in `TerritoireCoordonnees.fiche` and read back by the pages. */
export const ficheCoordonneesSchema = z.object({
  nom: texte(160),
  /** Where the building is. */
  adresse: adresseSchema.nullable(),
  /** Where to write, when the directory gives an address of its own for the mail. */
  adressePostale: adresseSchema.nullable(),
  telephone: texte(30).nullable(),
  courriel: z.email().max(120).nullable(),
  siteWeb: z
    .url({ protocol: /^https?$/ })
    .max(300)
    .nullable(),
  horaires: z.array(plageSchema).max(14),
  /** Free text of the directory on the opening hours, shown as written. */
  horairesNote: texte(600).nullable(),
  /** Page of the sheet on the directory: the source a reader opens to check. */
  ficheUrl: z.url({ protocol: /^https$/, hostname: /^lannuaire\.service-public\.gouv\.fr$/ }),
});

export type FicheCoordonnees = z.infer<typeof ficheCoordonneesSchema>;
export type AdresseCoordonnees = z.infer<typeof adresseSchema>;
export type PlageHoraire = z.infer<typeof plageSchema>;

/** One sheet of the directory, attached to the territory it speaks of. */
export interface FicheAnnuaire {
  niveau: CoordonneesNiveau;
  /** INSEE code of the commune, the department or the region. */
  code: string;
  /** Identifier of the sheet in the directory. */
  ficheId: string;
  /** Last change of the sheet, as the directory dates it (ISO instant). */
  modifieLe: string;
  fiche: FicheCoordonnees;
}

const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

/** A JSON list held in a text column of the directory; anything else reads as an empty list. */
function liste(valeur: unknown): Array<Record<string, unknown>> {
  if (typeof valeur !== "string" || valeur === "") return [];
  try {
    const lu: unknown = JSON.parse(valeur);
    return Array.isArray(lu)
      ? lu.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null)
      : [];
  } catch {
    return [];
  }
}

const chaine = (valeur: unknown): string => (typeof valeur === "string" ? valeur.trim() : "");

function adresse(entrees: Array<Record<string, unknown>>, type: string): AdresseCoordonnees | null {
  const entree = entrees.find((e) => e.type_adresse === type);
  if (!entree) return null;
  const lu = adresseSchema.safeParse({
    lignes: [
      entree.complement1,
      entree.complement2,
      entree.numero_voie,
      entree.service_distribution,
    ]
      .map(chaine)
      .filter(Boolean),
    codePostal: chaine(entree.code_postal),
    commune: chaine(entree.nom_commune),
  });
  return lu.success ? lu.data : null;
}

/** Opening hours, kept only when every range of the sheet is readable: half a week would mislead. */
function horaires(entrees: Array<Record<string, unknown>>): PlageHoraire[] {
  const plages: PlageHoraire[] = [];
  for (const entree of entrees) {
    const heures = [1, 2]
      .map((n) => [
        chaine(entree[`valeur_heure_debut_${n}`]).slice(0, 5),
        chaine(entree[`valeur_heure_fin_${n}`]).slice(0, 5),
      ])
      .filter(([debut, fin]) => debut || fin);
    const lu = plageSchema.safeParse({
      du: chaine(entree.nom_jour_debut),
      au: chaine(entree.nom_jour_fin),
      heures,
    });
    if (!lu.success || !JOURS.includes(lu.data.du) || !JOURS.includes(lu.data.au)) return [];
    plages.push(lu.data);
  }
  return plages.length <= 14 ? plages : [];
}

/** First value of a field the directory may fill with several, separated by `;`, `,` or spaces. */
function premier<T>(valeur: unknown, schema: z.ZodType<T>, separateur = /[;,\s]+/): T | null {
  const lu = schema.safeParse(chaine(valeur).split(separateur)[0]);
  return lu.success ? lu.data : null;
}

/** Department of an INSEE commune code: three characters overseas, two elsewhere. */
function departementDe(codeCommune: string): string {
  return /^9[78]/.test(codeCommune) ? codeCommune.slice(0, 3) : codeCommune.slice(0, 2);
}

/**
 * What a sheet is the seat of, read from its own name. The directory files under the same types
 * the secondary town halls of a merged commune and the assemblies with a status of their own
 * (Paris, Alsace, Corse, the overseas collectivities): those are left out, and their page keeps
 * the general text.
 */
function territoire(
  types: ReadonlySet<string>,
  nom: string,
  codeCommune: string
): Pick<FicheAnnuaire, "niveau" | "code"> | null {
  if (types.has("mairie")) {
    if (!/^Mairie\s+-\s/.test(nom) || /annexe|antenne|délégu/i.test(nom)) return null;
    return { niveau: "COM", code: codeCommune };
  }
  if (types.has("cg") && nom.startsWith("Conseil départemental - ")) {
    return { niveau: "DEP", code: departementDe(codeCommune) };
  }
  if (types.has("cr") && nom.startsWith("Conseil régional - ")) {
    const region = getRegionForDepartment(departementDe(codeCommune));
    return region ? { niveau: "REG", code: region.code } : null;
  }
  return null;
}

/** A row of the directory as a sheet, or null when it is not the seat of a territory we show. */
export function lireFicheAnnuaire(ligne: unknown): FicheAnnuaire | null {
  if (typeof ligne !== "object" || ligne === null) return null;
  const l = ligne as Record<string, unknown>;
  const nom = chaine(l.nom);
  const codeCommune = chaine(l.code_insee_commune);
  const ficheId = chaine(l.id);
  const modifieLe = new Date(chaine(l.date_modification_datetime));
  if (
    !/^[0-9][0-9AB][0-9]{3}$/.test(codeCommune) ||
    !ficheId ||
    Number.isNaN(modifieLe.getTime())
  ) {
    return null;
  }
  const types = new Set(liste(l.pivot).map((p) => chaine(p.type_service_local)));
  const cible = territoire(types, nom, codeCommune);
  if (!cible) return null;

  const adresses = liste(l.adresse);
  const sites = liste(l.site_internet);
  const fiche = ficheCoordonneesSchema.safeParse({
    nom,
    adresse: adresse(adresses, "Adresse"),
    adressePostale: adresse(adresses, "Adresse postale"),
    telephone: premier(liste(l.telephone)[0]?.valeur, texte(30), /[;,]+/),
    courriel: premier(l.adresse_courriel, z.email().max(120)),
    // The sheet lists the main site first; a labelled entry is a booking or a form page.
    siteWeb: premier(
      (sites.find((s) => !chaine(s.libelle)) ?? sites[0])?.valeur,
      z.url({ protocol: /^https?$/ }).max(300)
    ),
    horaires: horaires(liste(l.plage_ouverture)),
    // A note too long to be shown whole is left out, never cut.
    horairesNote: premier(l.commentaire_plage_ouverture, texte(600), /\u0000/),
    ficheUrl: chaine(l.url_service_public),
  });
  if (!fiche.success) return null;
  return { ...cible, ficheId, modifieLe: modifieLe.toISOString(), fiche: fiche.data };
}

/** Name compared without case, accents, hyphens or apostrophes. */
const cle = (nom: string) =>
  nom
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * One sheet per territory. A merged commune can hold several town halls filed as main ones: the
 * sheet kept is then the one named after the commune, and when none or several are, the commune
 * gets no sheet rather than the wrong address.
 */
export function ficheParTerritoire(
  fiches: readonly FicheAnnuaire[],
  nomsCommunes: ReadonlyMap<string, string>
): { retenues: FicheAnnuaire[]; ambigues: string[] } {
  const groupes = new Map<string, FicheAnnuaire[]>();
  for (const fiche of fiches) {
    const id = `${fiche.niveau}:${fiche.code}`;
    groupes.set(id, [...(groupes.get(id) ?? []), fiche]);
  }
  const retenues: FicheAnnuaire[] = [];
  const ambigues: string[] = [];
  for (const [id, groupe] of groupes) {
    let candidates = groupe;
    if (groupe.length > 1 && groupe[0]!.niveau === "COM") {
      const attendu = cle(`Mairie ${nomsCommunes.get(groupe[0]!.code) ?? ""}`);
      candidates = groupe.filter((f) => cle(f.fiche.nom) === attendu);
    }
    if (candidates.length === 1) retenues.push(candidates[0]!);
    else ambigues.push(id);
  }
  return { retenues, ambigues };
}

/** What a run writes, given the sheets kept and the rows stored. */
export interface PlanCoordonnees {
  /** New sheets, and sheets the directory changed since the stored copy. */
  aEcrire: FicheAnnuaire[];
  inchangees: number;
  /** Stored territories (`COM:35238`) the directory no longer gives a sheet for. */
  aRetirer: string[];
}

export function planCoordonnees(
  retenues: readonly FicheAnnuaire[],
  enBase: ReadonlyMap<string, { ficheId: string; modifieLe: string }>
): PlanCoordonnees {
  const aEcrire: FicheAnnuaire[] = [];
  const vues = new Set<string>();
  let inchangees = 0;
  for (const fiche of retenues) {
    const id = `${fiche.niveau}:${fiche.code}`;
    vues.add(id);
    const stockee = enBase.get(id);
    if (stockee?.ficheId === fiche.ficheId && stockee.modifieLe === fiche.modifieLe) inchangees++;
    else aEcrire.push(fiche);
  }
  return { aEcrire, inchangees, aRetirer: [...enBase.keys()].filter((id) => !vues.has(id)) };
}

/** "08:30" as "8 h 30", "18:00" as "18 h". */
function heure(hhmm: string): string {
  const [h, m] = hhmm.split(":");
  return m === "00" ? `${Number(h)} h` : `${Number(h)} h ${m}`;
}

/** One line per range of days: "Lundi au vendredi : 8 h 30 à 12 h, 14 h à 18 h". */
export function lignesHoraires(horairesFiche: readonly PlageHoraire[]): string[] {
  return horairesFiche.map((plage) => {
    const jours = plage.du === plage.au ? plage.du : `${plage.du} au ${plage.au.toLowerCase()}`;
    const heures = plage.heures.map(([debut, fin]) => `${heure(debut)} à ${heure(fin)}`);
    return `${jours} : ${heures.join(", ")}`;
  });
}

/** The address on one line, for a sentence or a link label. */
export function adresseEnLigne(a: AdresseCoordonnees): string {
  return [...a.lignes, `${a.codePostal} ${a.commune}`].join(", ");
}
