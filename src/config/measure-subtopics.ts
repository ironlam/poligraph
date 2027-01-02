import type { ThemeCategory } from "@/generated/prisma";

export const MEASURE_SUBTOPIC_TAXONOMY_VERSION = "2026-12-05-v6";

/** A reviewer approves at most this many subtopics on one revision. */
export const MAX_SUBTOPICS_PER_REVISION = 3;

/** `method` of an enrichment copied from the revision a correction replaces. */
export const CARRIED_FORWARD_METHOD = "carried-forward";
export const MEASURE_SUBTOPIC_PREVIOUS_TAXONOMY_VERSION = "2026-12-01-v5";

export type MeasureSubtopicDefinition = {
  slug: string;
  label: string;
  description: string;
  theme: ThemeCategory;
  aliases: string[];
  classifierGuidance?: string;
  selectionNeighborSlugs?: string[];
  sortOrder: number;
};

function topic(
  theme: ThemeCategory,
  sortOrder: number,
  slug: string,
  label: string,
  description: string,
  aliases: string[] = [],
  classifierGuidance?: string,
  selectionNeighborSlugs?: string[]
): MeasureSubtopicDefinition {
  return {
    theme,
    sortOrder,
    slug,
    label,
    description,
    aliases,
    classifierGuidance,
    selectionNeighborSlugs,
  };
}

/**
 * Initial closed vocabulary for programme navigation.
 *
 * These labels describe policy objects, never political camps, audiences or value judgments. A
 * measure can receive up to three entries, but only inside its already validated broad theme.
 */
export const MEASURE_SUBTOPICS: readonly MeasureSubtopicDefinition[] = [
  topic("ECONOMIE_BUDGET", 10, "fiscalite", "Fiscalité", "Impôts, taxes et prélèvements.", [
    "impôts",
    "taxes",
  ]),
  topic(
    "ECONOMIE_BUDGET",
    20,
    "finances-publiques",
    "Finances publiques",
    "Budget, dette et dépenses publiques."
  ),
  topic(
    "ECONOMIE_BUDGET",
    30,
    "entreprises-industrie",
    "Entreprises et industrie",
    "Entreprises, industrie, commerce et production."
  ),
  topic(
    "ECONOMIE_BUDGET",
    40,
    "pouvoir-achat",
    "Pouvoir d’achat",
    "Prix, consommation et pouvoir d’achat."
  ),

  topic(
    "EMPLOI_TRAVAIL",
    10,
    "emploi-travail",
    "Emploi et travail",
    "Emploi, contrats, temps et conditions de travail."
  ),
  topic(
    "EMPLOI_TRAVAIL",
    20,
    "salaires",
    "Salaires",
    "Rémunérations, salaire minimum et partage de la valeur."
  ),
  topic(
    "EMPLOI_TRAVAIL",
    30,
    "dialogue-social",
    "Dialogue social",
    "Syndicats, représentation des salariés et négociation collective."
  ),
  topic(
    "EMPLOI_TRAVAIL",
    40,
    "formation-professionnelle",
    "Formation professionnelle",
    "Apprentissage, reconversion et formation tout au long de la vie."
  ),
  topic("RETRAITES", 10, "retraites", "Retraites", "Âge, cotisations et pensions de retraite."),
  topic(
    "SOLIDARITES_PROTECTION_SOCIALE",
    10,
    "protection-sociale",
    "Protection sociale",
    "Prestations, minima sociaux et sécurité sociale."
  ),
  topic(
    "SOLIDARITES_PROTECTION_SOCIALE",
    20,
    "handicap-autonomie",
    "Handicap et autonomie",
    "Handicap, dépendance, accessibilité et accompagnement de l’autonomie."
  ),
  topic(
    "SOLIDARITES_PROTECTION_SOCIALE",
    30,
    "pauvrete-precarite",
    "Pauvreté et précarité",
    "Lutte contre la pauvreté, exclusion et accès aux droits sociaux."
  ),

  topic(
    "SECURITE_JUSTICE",
    10,
    "police-securite",
    "Police et sécurité",
    "Forces de sécurité et protection des personnes."
  ),
  topic(
    "SECURITE_JUSTICE",
    20,
    "justice",
    "Justice",
    "Organisation judiciaire, procédures et accès au droit."
  ),
  topic(
    "SECURITE_JUSTICE",
    30,
    "prisons",
    "Prisons",
    "Politique pénitentiaire et conditions de détention."
  ),
  topic(
    "SECURITE_JUSTICE",
    40,
    "droit-penal",
    "Droit pénal et peines",
    "Infractions, peines, récidive et réponse pénale.",
    ["délit", "infraction", "code pénal", "peine", "récidive", "excuse de minorité"],
    "Utiliser quand la mesure crée, supprime ou modifie une infraction, une peine, l’échelle des sanctions ou la réponse pénale (majorité pénale, excuse de minorité, imprescriptibilité). L’organisation des tribunaux et l’accès au droit restent dans justice, l’exécution des peines en détention dans prisons.",
    ["justice", "prisons"]
  ),
  topic(
    "SECURITE_JUSTICE",
    50,
    "securite-civile",
    "Sécurité civile et secours",
    "Pompiers, secours, sauvetage et gestion des catastrophes.",
    [
      "pompiers",
      "sapeurs-pompiers",
      "sécurité civile",
      "sauvetage en mer",
      "SNSM",
      "feux de forêt",
    ],
    "Utiliser pour les secours aux personnes, les pompiers, le sauvetage, la prévention et la gestion des catastrophes et des incendies. Les forces de police et de gendarmerie restent dans police-securite.",
    ["police-securite"]
  ),
  topic(
    "SOCIETE_DROITS_LIBERTES",
    10,
    "egalite-discriminations",
    "Égalité et discriminations",
    "Égalité devant la loi et lutte contre les discriminations.",
    [],
    "Utiliser pour les discriminations génériques ou fondées sur un critère autre que l’origine ou l’appartenance réelle ou supposée. Peut être associé à racisme-antisemitisme quand les deux périmètres sont explicitement traités."
  ),
  topic(
    "SOCIETE_DROITS_LIBERTES",
    20,
    "racisme-antisemitisme",
    "Racisme et antisémitisme",
    "Prévention et lutte contre le racisme, l’antisémitisme, la xénophobie et les discriminations fondées sur l’origine ou l’appartenance réelle ou supposée.",
    ["racisme", "raciste", "antisémitisme", "antisémite", "xénophobie", "discriminations raciales"],
    "Utiliser pour l’origine, la couleur de peau, l’appartenance ethnique ou religieuse réelle ou supposée, le racisme, l’antisémitisme ou la xénophobie. Le thème parent unique est une limite de la taxonomie actuelle, ce sous-thème n’est pas encore une facette transversale.",
    ["egalite-discriminations"]
  ),
  topic(
    "SOCIETE_DROITS_LIBERTES",
    30,
    "droits-des-femmes",
    "Droits des femmes",
    "Égalité entre les femmes et les hommes et droits reproductifs."
  ),
  topic(
    "SOCIETE_DROITS_LIBERTES",
    40,
    "famille-bioethique",
    "Famille et bioéthique",
    "Droit de la famille, filiation, bioéthique et fin de vie."
  ),
  topic(
    "SOCIETE_DROITS_LIBERTES",
    50,
    "libertes-publiques-societe",
    "Libertés publiques",
    "Libertés d’expression, d’association, de manifestation et de conscience."
  ),

  topic(
    "ENVIRONNEMENT_ENERGIE",
    10,
    "climat",
    "Climat",
    "Réduction des émissions et adaptation climatique."
  ),
  topic(
    "ENVIRONNEMENT_ENERGIE",
    20,
    "energie",
    "Énergie",
    "Production, sobriété et prix de l’énergie."
  ),
  topic(
    "ENVIRONNEMENT_ENERGIE",
    30,
    "biodiversite",
    "Biodiversité",
    "Espèces, espaces naturels et écosystèmes."
  ),
  topic(
    "ENVIRONNEMENT_ENERGIE",
    40,
    "pollutions-dechets",
    "Pollutions et déchets",
    "Déchets, qualité de l’air, sols et pollutions."
  ),
  topic(
    "ENVIRONNEMENT_ENERGIE",
    50,
    "mer-oceans",
    "Mer et océans",
    "Protection du milieu marin, des océans et du littoral.",
    ["océans", "milieu marin", "fonds marins", "aires marines protégées", "littoral"],
    "Utiliser pour la protection et la gestion du milieu marin et du littoral (aires marines, fonds marins, pollution marine, érosion côtière). La pêche reste dans peche, l’éolien en mer dans energie.",
    ["biodiversite", "pollutions-dechets"]
  ),
  topic(
    "ENVIRONNEMENT_ENERGIE",
    60,
    "eau",
    "Eau",
    "Ressource en eau, qualité, partage des usages et assainissement.",
    ["eau potable", "ressource en eau", "nappes phréatiques", "assainissement", "bassines"],
    "Utiliser quand la mesure porte sur la ressource en eau, sa qualité, son prix, son partage entre usages ou l’assainissement. Le milieu marin relève de mer-oceans.",
    ["pollutions-dechets", "climat"]
  ),

  topic(
    "SANTE",
    10,
    "acces-aux-soins",
    "Accès aux soins",
    "Déserts médicaux, professionnels et prise en charge."
  ),
  topic("SANTE", 20, "hopital", "Hôpital", "Hôpital public, urgences, capacités et personnels."),
  topic("SANTE", 30, "prevention-sante", "Prévention", "Prévention, dépistage et santé publique."),
  topic(
    "SANTE",
    40,
    "sante-mentale",
    "Santé mentale",
    "Psychiatrie, santé mentale et accompagnement psychologique."
  ),
  topic(
    "SANTE",
    50,
    "sante-sexuelle-reproductive",
    "Santé sexuelle et reproductive",
    "IVG, contraception, fertilité, PMA et santé gynécologique.",
    [
      "IVG",
      "interruption volontaire de grossesse",
      "contraception",
      "PMA",
      "procréation médicalement assistée",
      "endométriose",
      "fertilité",
    ],
    "Utiliser pour l’accès aux soins et la prévention en santé sexuelle et reproductive. Une mesure rangée dans Société, droits et libertés qui traite l’IVG comme une liberté relève de droits-des-femmes.",
    ["prevention-sante", "acces-aux-soins"]
  ),

  topic(
    "EDUCATION_RECHERCHE",
    10,
    "ecole",
    "École",
    "Enseignement primaire et secondaire, personnels et élèves."
  ),
  topic(
    "EDUCATION_RECHERCHE",
    20,
    "enseignement-superieur-recherche",
    "Enseignement supérieur et recherche",
    "Universités, étudiants et recherche publique."
  ),
  topic(
    "CULTURE",
    30,
    "culture-medias",
    "Culture et médias",
    "Création, patrimoine, médias et audiovisuel."
  ),
  topic(
    "SPORT_JEUNESSE",
    40,
    "jeunesse-sport",
    "Jeunesse et sport",
    "Jeunesse, vie associative et pratiques sportives."
  ),
  topic(
    "CULTURE",
    50,
    "jeu-video",
    "Jeu vidéo",
    "Création, formation, travail et pratique du jeu vidéo et de l’e-sport.",
    ["jeux vidéo", "e-sport", "esport", "studios de jeu"]
  ),

  topic(
    "INSTITUTIONS",
    10,
    "constitution",
    "Constitution",
    "Constitution, pouvoirs publics et équilibre institutionnel."
  ),
  topic(
    "INSTITUTIONS",
    20,
    "democratie-elections",
    "Démocratie et élections",
    "Scrutins, participation et représentation politique."
  ),
  topic(
    "INSTITUTIONS",
    30,
    "collectivites-territoires",
    "Collectivités et territoires",
    "Décentralisation et compétences territoriales."
  ),
  topic(
    "INSTITUTIONS",
    40,
    "services-publics",
    "Services publics",
    "Organisation, accès et moyens des services publics."
  ),

  topic(
    "AFFAIRES_ETRANGERES_DEFENSE",
    10,
    "union-europeenne",
    "Union européenne",
    "Institutions, politiques et droit de l’Union européenne."
  ),
  topic(
    "AFFAIRES_ETRANGERES_DEFENSE",
    20,
    "diplomatie",
    "Diplomatie",
    "Relations internationales, traités et diplomatie."
  ),
  topic(
    "AFFAIRES_ETRANGERES_DEFENSE",
    30,
    "defense",
    "Défense",
    "Armées, doctrine, équipements et service national."
  ),
  topic(
    "AFFAIRES_ETRANGERES_DEFENSE",
    40,
    "cooperation-developpement",
    "Coopération et développement",
    "Aide au développement et coopération internationale."
  ),

  topic(
    "NUMERIQUE_TECH",
    10,
    "innovation-ia",
    "Innovation et IA",
    "Innovation technologique et intelligence artificielle."
  ),
  topic(
    "NUMERIQUE_TECH",
    20,
    "donnees-vie-privee",
    "Données et vie privée",
    "Données personnelles, surveillance et vie privée."
  ),
  topic(
    "NUMERIQUE_TECH",
    30,
    "plateformes-numeriques",
    "Plateformes numériques",
    "Régulation des plateformes et des services en ligne."
  ),
  topic(
    "NUMERIQUE_TECH",
    40,
    "cybersecurite",
    "Cybersécurité",
    "Sécurité informatique et résilience numérique."
  ),

  topic("IMMIGRATION", 10, "asile", "Asile", "Droit d’asile et accueil des demandeurs."),
  topic(
    "IMMIGRATION",
    20,
    "sejour-eloignement",
    "Séjour et éloignement",
    "Titres de séjour, régularisation et éloignement."
  ),
  topic(
    "IMMIGRATION",
    30,
    "frontieres",
    "Frontières",
    "Contrôle des frontières et politique des visas."
  ),
  topic(
    "IMMIGRATION",
    40,
    "integration-nationalite",
    "Intégration et nationalité",
    "Intégration, naturalisation et accès à la nationalité."
  ),

  topic(
    "AGRICULTURE_ALIMENTATION",
    10,
    "agriculture",
    "Agriculture",
    "Exploitations, revenus agricoles et modèles de production."
  ),
  topic(
    "AGRICULTURE_ALIMENTATION",
    20,
    "alimentation",
    "Alimentation",
    "Qualité, prix, sécurité et accès à l’alimentation."
  ),
  topic(
    "AGRICULTURE_ALIMENTATION",
    30,
    "peche",
    "Pêche",
    "Filières de pêche et ressources marines."
  ),
  topic(
    "AGRICULTURE_ALIMENTATION",
    40,
    "ruralite",
    "Ruralité",
    "Services, économie et aménagement des territoires ruraux."
  ),

  topic(
    "LOGEMENT_URBANISME",
    10,
    "acces-au-logement",
    "Accès au logement",
    "Accès, aides, hébergement et lutte contre le sans-abrisme."
  ),
  topic(
    "LOGEMENT_URBANISME",
    20,
    "loyers",
    "Loyers",
    "Niveau, encadrement et évolution des loyers."
  ),
  topic(
    "LOGEMENT_URBANISME",
    30,
    "logement-social",
    "Logement social",
    "Construction, attribution et gestion du parc social."
  ),
  topic(
    "LOGEMENT_URBANISME",
    40,
    "construction-renovation",
    "Construction et rénovation",
    "Construction, rénovation énergétique et qualité de l’habitat."
  ),
  topic(
    "LOGEMENT_URBANISME",
    50,
    "urbanisme-amenagement",
    "Urbanisme et aménagement",
    "Droit des sols, artificialisation et aménagement des villes.",
    [
      "urbanisme",
      "artificialisation",
      "zéro artificialisation nette",
      "plan local d’urbanisme",
      "permis de construire",
    ],
    "Utiliser pour les règles d’occupation des sols et d’aménagement (zéro artificialisation nette, plan local d’urbanisme, permis de construire, rénovation urbaine des quartiers). La production de logements et la rénovation énergétique restent dans construction-renovation.",
    ["construction-renovation"]
  ),

  topic(
    "TRANSPORTS",
    10,
    "ferroviaire",
    "Ferroviaire",
    "Trains, réseau ferré, gares et fret ferroviaire."
  ),
  topic(
    "TRANSPORTS",
    20,
    "routes-automobile",
    "Routes et automobile",
    "Routes, véhicules, circulation et sécurité routière."
  ),
  topic(
    "TRANSPORTS",
    30,
    "transports-collectifs",
    "Transports collectifs",
    "Bus, métros, tramways et tarification collective."
  ),
  topic(
    "TRANSPORTS",
    40,
    "aerien-maritime",
    "Aérien et maritime",
    "Aviation, ports, navigation et transport maritime."
  ),
];

export function getMeasureSubtopicsForTheme(
  theme: ThemeCategory
): readonly MeasureSubtopicDefinition[] {
  return MEASURE_SUBTOPICS.filter((subtopic) => subtopic.theme === theme);
}
