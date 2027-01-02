<p align="center">
  <a href="https://poligraph.fr">
    <img alt="Poligraph" src="https://poligraph.fr/logo.svg" width="200">
  </a>
</p>

<p align="center">
  <strong>Observatoire citoyen des responsables politiques français</strong><br>
  Données publiques, regard indépendant
</p>

<p align="center">
  <a href="https://poligraph.fr">poligraph.fr</a> ·
  <a href="https://github.com/ironlam/poligraph/issues">Issues</a> ·
  <a href="./CONTRIBUTING.md">Contribuer</a>
</p>

<p align="center">
  <a href="https://github.com/ironlam/poligraph/actions/workflows/ci.yml"><img src="https://github.com/ironlam/poligraph/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/ironlam/poligraph/actions/workflows/sync-daily.yml"><img src="https://github.com/ironlam/poligraph/actions/workflows/sync-daily.yml/badge.svg" alt="Sync Daily"></a>
  <a href="https://github.com/ironlam/poligraph/actions/workflows/test-quality.yml"><img src="https://github.com/ironlam/poligraph/actions/workflows/test-quality.yml/badge.svg" alt="Quality"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-blue.svg" alt="License: AGPL-3.0"></a>
</p>

---

## Qu'est-ce que Poligraph ?

Poligraph centralise les informations publiques sur les responsables politiques français : mandats, votes parlementaires, déclarations de patrimoine, affaires judiciaires, activité législative et couverture médiatique. Le tout sourcé, vérifiable et présenté de manière factuelle.

### Principes fondateurs

|                             |                                                        |
| --------------------------- | ------------------------------------------------------ |
| **Transparence**            | Toute information est sourcée et vérifiable            |
| **Neutralité**              | Présentation factuelle, sans orientation politique     |
| **Légalité**                | Uniquement des données publiques                       |
| **Présomption d'innocence** | Mentionnée systématiquement pour les affaires en cours |

## Fonctionnalités

### Fiches politiques

- Députés, sénateurs, eurodéputés, ministres, maires
- Parcours politique complet : mandats, partis, fonctions, carrière Wikidata
- Photos officielles, biographies générées par IA
- Score de notoriété calculé automatiquement
- Watchlist personnelle (Mon Observatoire)

### Votes et législation

- Scrutins de l'Assemblée nationale et du Sénat avec résumés IA
- Vote individuel de chaque parlementaire (pour / contre / abstention)
- Taux de participation et classement par parlementaire
- Suivi des dossiers législatifs : statut, timeline des actes, amendements, auteurs
- Liens croisés entre scrutins et dossiers législatifs
- Impact citoyen généré par IA pour chaque vote

### Transparence financière

- Déclarations de patrimoine HATVP (intérêts et activités)
- Portefeuille immobilier, valeurs mobilières, revenus

### Affaires judiciaires

- Découverte automatique via Wikidata et presse (analyse IA)
- Timeline des procédures (mise en examen, condamnation)
- Modération éditoriale avec triage IA
- Fact-checks agrégés (AFP, Les Décodeurs)

### Élections

- Municipales 2026 : candidatures, résultats par commune
- Historique des élections municipales 2020
- Pages par département et par institution

### Exploration

- Recherche tolérante aux accents, à l'ordre des mots et aux fautes de frappe (personnes, partis, affaires, scrutins, communes)
- Recherche par code postal et département
- Filtres par parti, mandat, statut, chambre
- Comparateur de politiques (votes, patrimoine)
- Carte interactive des élus
- Récap hebdomadaire

### IA responsable

L'IA est utilisée de manière ciblée et auditable, jamais pour produire du contenu éditorial libre.

#### Assistant citoyen (RAG)

Un assistant conversationnel permet d'interroger les données politiques en langage naturel : "Mon député a-t-il voté la réforme des retraites ?", "Quels sénateurs ont des affaires en cours ?". L'architecture RAG (pgvector + embeddings Voyage AI + reranking) garantit que les réponses sont ancrées dans les données vérifiées de la base, sans hallucination. Des garde-fous éditoriaux sont intégrés : présomption d'innocence automatique, refus de spéculer, sources traçables.

#### Résolution d'identité multi-sources

Le coeur technique de Poligraph : réconcilier les élus à travers 9+ bases de données officielles aux conventions de nommage incompatibles (nom de naissance, nom d'usage, nom de bulletin, accents, particules). Pour les 99,6% d'élus locaux sans identifiant Wikidata, un pipeline de matching flou avec scoring de confiance (SAME >= 0.95 auto-lié, UNDECIDED 0.70-0.95 revue humaine) permet de croiser les sources sans intervention manuelle à l'échelle.

#### Autres usages IA

- Impact citoyen généré pour chaque vote parlementaire (vulgarisation, neutralité stricte)
- Résumés automatiques des scrutins et dossiers législatifs
- Découverte d'affaires judiciaires dans la presse (classification + détection de mentions)
- Biographies générées à partir de données structurées Wikidata, puis validées
- Classification thématique des textes de loi (13 domaines)
- Newsletter hebdomadaire "Alerte Vote" avec contenu éditorial IA
- Auto-publication sur les réseaux sociaux (Twitter, Bluesky)

## Stack technique

| Technologie         | Usage                                           |
| ------------------- | ----------------------------------------------- |
| **Next.js 16**      | Framework React (App Router, Server Components) |
| **TypeScript**      | Typage statique (strict)                        |
| **Prisma 7**        | ORM (150 modèles au 02/01/2027)                 |
| **PostgreSQL**      | Base de données (Supabase) + pgvector           |
| **Tailwind CSS**    | Styles                                          |
| **shadcn/ui**       | Composants UI                                   |
| **Inngest**         | Orchestration de jobs asynchrones               |
| **Claude, Mistral** | Génération IA (résumés, impacts, bios, analyse) |
| **Voyage AI**       | Embeddings vectoriels (chatbot RAG)             |
| **Mailjet**         | Newsletter hebdomadaire                         |
| **Vercel**          | Hébergement et CDN                              |

## Installation

### Prérequis

- Node.js 24
- Compte Supabase (gratuit)

### Setup local

```bash
git clone https://github.com/ironlam/poligraph.git
cd poligraph

npm install

cp .env.example .env
# Éditer .env avec vos credentials Supabase

npm run db:generate
npm run db:push
npm run dev
```

`db:push` sert à une base locale ou jetable. La production n'est jamais migrée par le build : voir [RUNBOOK.md, « Migrations en production »](./docs/RUNBOOK.md#15-migrations-en-production).

### Variables d'environnement requises

| Variable                   | Description                       | Obligatoire                |
| -------------------------- | --------------------------------- | -------------------------- |
| `DATABASE_URL`             | URL PostgreSQL (Supabase)         | Oui                        |
| `ANTHROPIC_API_KEY`        | Clé API Anthropic (génération IA) | Pour les scripts IA        |
| `MISTRAL_API_KEY`          | Clé API Mistral (génération IA)   | Pour les scripts IA        |
| `GOOGLE_FACTCHECK_API_KEY` | Clé API Google Fact Check         | Pour `sync:factchecks`     |
| `VOYAGE_API_KEY`           | Clé Voyage AI (embeddings)        | Pour le chatbot            |
| `MAILJET_API_KEY`          | Clé Mailjet                       | Pour la newsletter         |
| `ADMIN_PASSWORD`           | Mot de passe admin                | Pour l'admin               |
| `ADMIN_SESSION_SECRET`     | Clé de session indépendante       | Pour l'admin               |
| `ADMIN_SESSION_KEY_ID`     | Identifiant de clé de session     | Pour l'admin               |
| `ADMIN_SESSION_EPOCH`      | Epoch global monotone             | Pour l'admin               |
| `ADMIN_TOTP_SECRET`        | Secret du second facteur admin    | Pour l'admin en production |

Voir `docs/DATASOURCES.md` pour la liste complète.

## Sources de données

| Source                                                             | Données                                       | Fréquence       |
| ------------------------------------------------------------------ | --------------------------------------------- | --------------- |
| [Assemblée nationale](https://data.assemblee-nationale.fr)         | Députés, votes, dossiers législatifs          | Quotidienne     |
| [Sénat](https://www.senat.fr/open-data.html)                       | Sénateurs, votes                              | Quotidienne     |
| [data.gouv.fr](https://www.data.gouv.fr)                           | Gouvernement, élections, RNE                  | À la demande    |
| [HATVP](https://www.hatvp.fr/open-data/)                           | Déclarations de patrimoine                    | Hebdomadaire    |
| [Wikidata](https://www.wikidata.org)                               | Enrichissement, affaires, décès               | Hebdomadaire    |
| [Judilibre](https://www.courdecassation.fr/acces-rapide-judilibre) | Décisions de justice, par référence           | À la demande    |
| Flux RSS presse                                                    | Mentions médiatiques                          | 3 fois par jour |
| [Google Fact Check API](https://toolbox.google.com/factcheck/apis) | Fact-checks                                   | 3 fois par jour |
| [Arcom](https://www.data.gouv.fr/organizations/arcom/)             | Temps de parole à la radio et à la télévision | À la demande    |

### Synchronisation

```bash
# Politiques
npm run sync:assemblee         # Députés (open data de l'Assemblée, AMO10)
npm run sync:senat             # Sénateurs (API senat.fr)
npm run sync:gouvernement      # Ministres (corrections + data.gouv.fr)

# Votes et législation
npm run sync:scrutins-an       # Scrutins Assemblée nationale
npm run sync:scrutins-senat    # Scrutins Sénat
npm run sync:legislation       # Dossiers législatifs

# Transparence
npm run sync:hatvp             # Déclarations HATVP

# Enrichissement
npm run sync:wikidata-ids      # Réconciliation Wikidata
npm run discover:affairs       # Affaires judiciaires (Wikidata + Wikipedia)
npm run sync:press             # Articles de presse (RSS)
npm run sync:factchecks        # Fact-checks

# Pré-calcul
npm run sync:compute-stats     # Stats de participation et classements
```

Une **synchronisation quotidienne** (`sync:daily`) tourne trois fois par jour via GitHub Actions (`sync-daily.yml`) : votes récents, législation active, presse, fact-checks et scores. Les listes d'élus, la HATVP et les affaires Wikidata sont synchronisées chaque semaine. Certaines sources sont lancées à la demande. Le détail par source est dans [DATASOURCES.md](./docs/DATASOURCES.md).

## Structure du projet

```
src/
├── app/                     # 211 pages, dont 68 d'administration (Next.js App Router)
│   ├── politiques/          # Fiches politiques
│   ├── votes/               # Scrutins et votes
│   ├── affaires/            # Affaires judiciaires
│   ├── assemblee/           # Dossiers législatifs
│   ├── declarations-*/      # Patrimoine HATVP
│   ├── elections/           # Élections municipales
│   ├── statistiques/        # Dashboard stats
│   ├── comparer/            # Comparateur
│   ├── chat/                # Chatbot IA
│   ├── mon-observatoire/    # Watchlist personnelle
│   ├── presse/              # Revue de presse
│   ├── mon-depute/          # Recherche par code postal
│   ├── admin/               # Interface d'administration
│   └── api/                 # Endpoints REST
├── components/              # 46 répertoires de composants React
├── services/
│   └── sync/                # 127 fichiers de synchronisation
├── inngest/                 # 49 fonctions Inngest (sync, IA, newsletter, social)
├── lib/                     # Utilitaires (DB, API clients, cache, email, social)
│   └── data/                # 130 modules de données (couche cachée)
├── config/                  # Labels, constantes, Wikidata Q-IDs
└── types/                   # Types TypeScript partagés

scripts/                     # 257 fichiers (scripts CLI et utilitaires)
data/                        # Corrections manuelles (gouvernement, etc.)
docs/                        # Documentation technique
```

Chiffres mesurés le 02/01/2027 par `scripts/docs-facts.sh` (règles de comptage dans le script).

## Documentation

| Document                                    | Description                                         |
| ------------------------------------------- | --------------------------------------------------- |
| [AGENTS.md](./AGENTS.md)                    | Guide pour les assistants IA contributeurs          |
| [ARCHITECTURE.md](./docs/ARCHITECTURE.md)   | Architecture technique                              |
| [DATASOURCES.md](./docs/DATASOURCES.md)     | Sources de données et pipeline                      |
| [DATA-MATCHING.md](./docs/DATA-MATCHING.md) | Croisement de données et matching                   |
| [RUNBOOK.md](./docs/RUNBOOK.md)             | Exploitation, incidents et migrations en production |
| [LEGAL.md](./docs/LEGAL.md)                 | Cadre juridique                                     |
| [CONTRIBUTING.md](./CONTRIBUTING.md)        | Guide de contribution                               |
| [SECURITY.md](./SECURITY.md)                | Politique de sécurité                               |

## Écosystème

| Projet                                                            | Description                           |
| ----------------------------------------------------------------- | ------------------------------------- |
| [poligraph](https://github.com/ironlam/poligraph)                 | Application web principale            |
| [poligraph-mcp](https://github.com/ironlam/poligraph-mcp)         | Serveur MCP pour agents IA            |
| [poligraph-wikibot](https://github.com/ironlam/poligraph-wikibot) | Bot Wikidata (contribution open data) |

## Soutenir le projet

Poligraph est maintenu par l'association Sankofa (loi 1901). Vous pouvez soutenir le projet financièrement :

- [HelloAsso](https://www.helloasso.com/associations/association-sankofa/formulaires/1) : don ponctuel ou mensuel à l'association Sankofa
- [Tipeee](https://fr.tipeee.com/poligraph) : soutien récurrent, versé à l'association
- [Ko-fi](https://ko-fi.com/ironlam) : don ponctuel, versé à l'association

## Contribuer

Les contributions sont les bienvenues ! Consultez le guide [CONTRIBUTING.md](./CONTRIBUTING.md).

### Contribuer avec un assistant IA

Les assistants IA (Claude Code, Cursor, Codex, Aider, etc.) sont utilisés pour contribuer à Poligraph. Les règles qu'ils doivent suivre sont codifiées dans [AGENTS.md](./AGENTS.md) : principes éditoriaux opposables (présomption d'innocence, non-partisanerie, sources vérifiées), architecture, conventions de code, et la liste explicite de ce qu'un assistant ne doit jamais générer (biographies libres, faits chiffrés dans les bios, logique asymétrique par parti). Lisez ce fichier avant de lancer un agent sur le repo.

## Licence

Ce projet est sous licence [AGPL-3.0](./LICENSE).

---

<sub>Ce projet utilise exclusivement des données publiques. Les affaires judiciaires mentionnées sont documentées par des sources de presse vérifiables. La présomption d'innocence s'applique à toute personne non définitivement condamnée.</sub>
