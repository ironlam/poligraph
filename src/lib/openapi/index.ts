import swaggerJsdoc from "swagger-jsdoc";
import { DATA_REUSE_TERMS_PATH, SITE_URL } from "@/config/site";

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "Poligraph API",
      version: "1.3.0",
      description: `
API publique pour accéder aux données des représentants politiques français.

## Endpoints disponibles

| Endpoint | Description |
|----------|-------------|
| \`/api/politiques\` | Liste des représentants politiques |
| \`/api/politiques/{slug}\` | Détails d'un représentant |
| \`/api/politiques/{slug}/affaires\` | Affaires judiciaires d'un représentant |
| \`/api/politiques/{slug}/votes\` | Votes parlementaires d'un représentant |
| \`/api/politiques/{slug}/relations\` | Relations d'un représentant |
| \`/api/affaires\` | Toutes les affaires judiciaires documentées |
| \`/api/votes\` | Liste des scrutins parlementaires |
| \`/api/partis\` | Liste des partis politiques |
| \`/api/partis/{slug}\` | Détails d'un parti politique |
| \`/api/mandats\` | Liste des mandats politiques |
| \`/api/elections\` | Liste des élections |
| \`/api/elections/{slug}\` | Détails d'une élection |
| \`/api/elections/{slug}/measures\` | Mesures de programme d'une présidentielle |
| \`/api/fraicheur\` | Fraîcheur de chaque jeu de données (dernière synchro, dernière modification) |

## Identifiants

Les entités citables (politiques, mandats, affaires, fact-checks, scrutins, partis, élections) portent, en plus de \`id\` (identifiant technique) et de \`slug\` quand elles ont une page, un \`poligraphId\` (ex. \`PG-000062\`), l'identifiant public stable. Il est servi par les endpoints listés ci-dessus, sauf \`/api/politiques/{slug}/relations\` ; les objets \`Source\`, \`Vote\` et \`Declaration\` n'en ont pas. Utilisez \`poligraphId\` pour citer une entité ou joindre l'API aux exports CSV : il ne change jamais, et https://poligraph.fr/id/{poligraphId} redirige vers la page. Voir https://poligraph.fr/docs/api#poligraphid

## Pagination

Les endpoints de liste supportent la pagination :
- \`page\` : Numéro de page (défaut: 1)
- \`limit\` : Éléments par page (défaut: 20, max: 100)

## Conditions de réutilisation

Les données traitées par Poligraph (mesures de programme, rapprochements entre mesures et dossiers législatifs, classification, sourçage) relèvent du droit du producteur de base de données (CPI, art. L341-1 et suivants). Réutilisation pédagogique, journalistique et de recherche autorisée avec citation et lien. Extraction ou republication substantielle et usage commercial soumis à accord écrit préalable. Les données publiques d'origine gardent leur licence. Détails : https://poligraph.fr/docs/api#licence

## Utilisation responsable

Merci de faire un usage raisonnable de l'API.

Les exports CSV (\`/api/export/affaires\`, \`/api/export/politiques\`, \`/api/export/factchecks\`, \`/api/export/identifiants\`, \`/api/export/votes\`) acceptent 5 requêtes par minute et par adresse IP, sur une fenêtre glissante. Les fichiers des jeux publiés sur data.gouv.fr, appelés à l'adresse exacte de leur fiche (\`/api/export/identifiants\`, \`/api/export/votes?limit=50000\`, \`/api/export/gouvernements/personnes\`, \`/api/export/gouvernements/fonctions\`), acceptent 20 requêtes par minute. Au-delà, l'API répond \`429\` et indique dans l'en-tête \`Retry-After\` le nombre de secondes à attendre. Chaque réponse porte aussi \`X-RateLimit-Limit\`, \`X-RateLimit-Remaining\` et \`X-RateLimit-Reset\` (horodatage Unix en millisecondes).

Le paramètre \`limit\` plafonne chaque export à 50 000 enregistrements par requête, et un export peut rester en cache jusqu'à 24 heures. Un téléchargement par jour suffit pour suivre les mises à jour. Un client qui continue d'envoyer des requêtes malgré les réponses \`429\` est refusé en amont de l'API, sans ces en-têtes.
      `.trim(),
      contact: {
        name: "Poligraph",
        url: "https://poligraph.fr",
      },
      // Terms of the data served. The code licence (AGPL-3.0) lives in the repository.
      license: {
        name: "Conditions de réutilisation Poligraph",
        url: `${SITE_URL}${DATA_REUSE_TERMS_PATH}`,
      },
    },
    tags: [
      {
        name: "Politiques",
        description: "Représentants politiques français",
      },
      {
        name: "Partis",
        description: "Partis politiques français",
      },
      {
        name: "Mandats",
        description: "Mandats politiques (députés, sénateurs, ministres, etc.)",
      },
      {
        name: "Élections",
        description: "Élections et candidatures",
      },
      {
        name: "Élus locaux",
        description: "Élus locaux (maires, conseillers municipaux, etc.)",
      },
      {
        name: "Territoires",
        description: "Communes, départements et régions : élus, parlementaires, résultats, sources",
      },
      {
        name: "Affaires",
        description: "Affaires judiciaires documentées avec sources",
      },
      {
        name: "Fact-checks",
        description: "Fact-checks des déclarations publiques",
      },
      {
        name: "Votes",
        description: "Votes parlementaires (scrutins publics)",
      },
      {
        name: "Relations",
        description: "Relations entre représentants politiques",
      },
      {
        name: "Exports",
        description: "Exports CSV en masse pour l'analyse statistique",
      },
      {
        name: "Fraîcheur",
        description: "Date de la dernière synchronisation et de la dernière modification par jeu",
      },
    ],
  },
  apis: [
    "./src/lib/openapi/schemas.ts",
    "./src/app/api/politiques/route.ts",
    "./src/app/api/politiques/[[]slug[]]/route.ts",
    "./src/app/api/politiques/[[]slug[]]/affaires/route.ts",
    "./src/app/api/politiques/[[]slug[]]/votes/route.ts",
    "./src/app/api/politiques/[[]slug[]]/relations/route.ts",
    "./src/app/api/politiques/[[]slug[]]/factchecks/route.ts",
    "./src/app/api/affaires/route.ts",
    "./src/app/api/factchecks/route.ts",
    "./src/app/api/votes/route.ts",
    "./src/app/api/partis/route.ts",
    "./src/app/api/partis/[[]slug[]]/route.ts",
    "./src/app/api/mandats/route.ts",
    "./src/app/api/elections/route.ts",
    "./src/app/api/elections/[[]slug[]]/route.ts",
    "./src/app/api/elections/[[]slug[]]/measures/route.ts",
    "./src/app/api/export/affaires/route.ts",
    "./src/app/api/export/politiques/route.ts",
    "./src/app/api/export/factchecks/route.ts",
    "./src/app/api/export/identifiants/route.ts",
    "./src/app/api/export/votes/route.ts",
    "./src/app/api/fraicheur/route.ts",
    "./src/app/api/export/territoires/communes/[[]departement[]]/route.ts",
    "./src/app/api/export/territoires/departements/route.ts",
    "./src/app/api/export/territoires/regions/route.ts",
    "./src/app/api/v1/elus/route.ts",
    "./src/app/api/v1/elus/[[]id[]]/route.ts",
    "./src/app/api/v1/elus/search/route.ts",
    "./src/app/api/v1/communes/[[]codeInsee[]]/route.ts",
    "./src/app/api/v1/territoires/communes/[[]code[]]/route.ts",
    "./src/app/api/v1/territoires/departements/[[]code[]]/route.ts",
    "./src/app/api/v1/territoires/regions/[[]slug[]]/route.ts",
  ],
};

export const openapiSpec = swaggerJsdoc(options);
