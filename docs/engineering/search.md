# Recherche

Comment fonctionne la recherche du site, et comment brancher une nouvelle page dessus.

## Principe

**Un seul moteur, un périmètre par page.** Toutes les surfaces cherchent de la même façon (accents, ordre des mots, fautes de frappe), mais chacune ne renvoie que ses propres objets :

| Surface                                    | Ce qu'elle renvoie                                      |
| ------------------------------------------ | ------------------------------------------------------- |
| Barre globale (Cmd+K) et page `/recherche` | Tous les types, groupés par catégorie                   |
| Listing `/politiques`, autocomplétion      | Personnes                                               |
| Recherche du Parlement                     | Scrutins, dossiers législatifs, groupes, parlementaires |
| Listings affaires, fact-checks, partis     | Uniquement les objets de la page                        |

Seule la barre globale mélange les types. Sur `/affaires`, « fillon » liste les affaires Fillon, jamais sa fiche ni une commune.

## Où vit le code

| Fichier                                  | Rôle                                                                                      |
| ---------------------------------------- | ----------------------------------------------------------------------------------------- |
| `src/lib/search/name-normalize.ts`       | Normalisation pure de la saisie, sans import de base (utilisable côté client)             |
| `src/lib/search/engine.ts`               | Moteur commun : analyse de la saisie, passes lexicale et approchante, registre des champs |
| `src/lib/search/politician-name.ts`      | Recherche de personnes, classée par notoriété                                             |
| `src/lib/search/scopes/<domaine>.ts`     | Périmètre d'un listing : ids correspondant à une saisie, un fichier par domaine           |
| `src/lib/search/intents.ts`              | Détection textuelle des intentions (sans base)                                            |
| `src/lib/search/shortcuts.ts`            | Résolution des raccourcis affichés au-dessus des résultats                                |
| `src/lib/search/party-query.ts`          | Normalisation des requêtes de parti et index des noms usuels                              |
| `src/lib/search/popular-index.ts`        | Index des personnes les plus connues, servi au navigateur                                 |
| `src/components/search/popular-index.ts` | Recherche instantanée dans cet index, côté navigateur (Orama)                             |
| `src/config/party-search-aliases.ts`     | Liste éditoriale des noms usuels des partis                                               |
| `src/app/api/search/*`                   | Routes publiques (global, politicians, parlement, parties, log...)                        |

## Normalisation

La saisie et la donnée sont ramenées à la même forme : minuscules, sans accents, ligatures dépliées, tout ce qui n'est ni lettre ni chiffre devient une espace. « Jean-Luc Mélenchon » donne `jean luc melenchon`.

- Côté PostgreSQL : `public.search_name_normalize(text)`, déclarée `IMMUTABLE` (elle appelle `unaccent` avec un dictionnaire explicite). C'est ce qui la rend indexable, contrairement à `unaccent()` seule.
- Côté TypeScript : `normalizeNameQuery()`, son miroir exact. Toute modification de l'une doit être reportée dans l'autre.

Pour les titres (`kind: "text"`), les mots outils (`de`, `la`, `pour`...) sont retirés, sauf si la saisie ne contient qu'eux. Pour les noms (`kind: "name"`), tous les mots comptent : « le » de « Le Pen » est utile.

## Le moteur commun (`engine.ts`)

### Deux passes

1. **Lexicale** : chaque mot tapé apparaît dans le champ, dans n'importe quel ordre. Un mot de trois lettres ou moins doit commencer un mot du champ (« lfi » ne trouve pas « Montgolfier »). Rang : le champ commence par toute la saisie (3), chaque mot commence un mot (2), sinon (1). L'appelant départage à rang égal.
2. **Approchante** : similarité trigramme stricte (`<<%`, `strict_word_similarity`), pour les fautes (« melanchon »). Elle ne tourne **que si la passe lexicale ne trouve rien**, et ses résultats ne se mélangent jamais aux exacts.

Le résultat porte un `matchKind` (`exact` ou `approximate`) que l'interface peut signaler (« orthographe proche »).

### Registre `SEARCH_FIELDS`

Chaque champ cherchable y est déclaré une fois. Sur une grande table, son expression est **exactement** celle d'un index GIN trigramme : si elle diverge d'un caractère, PostgreSQL revient au balayage complet sans erreur. Les petites tables (partis, groupes, affaires) n'ont pas d'index, le calcul à la volée y suffit.

| Champ            | Source                                        | Index                                      |
| ---------------- | --------------------------------------------- | ------------------------------------------ |
| `politicianName` | `Politician.searchName` (colonne par trigger) | `Politician_searchName_trgm_idx`           |
| `scrutinTitle`   | titre du scrutin                              | `Scrutin_title_search_trgm_idx`            |
| `dossierTitle`   | titre légal et titre court                    | `LegislativeDossier_title_search_trgm_idx` |
| `factCheckTitle` | titre du fact-check                           | `FactCheck_title_search_trgm_idx`          |
| `communeName`    | nom de la commune                             | `Commune_name_search_trgm_idx`             |
| `partyName`      | nom et sigle                                  | aucun                                      |
| `groupName`      | nom, code et sigle du groupe                  | aucun                                      |
| `affairTitle`    | titre de l'affaire et nom de la personne      | aucun                                      |
| `measureText`    | texte publié d'une mesure, par candidature    | aucun                                      |

### API

- `parseSearchQuery(raw, kind)` : forme normalisée et mots, ou `null` sous deux caractères utiles (aucune requête).
- `lexicalMatch(field, query)` / `approximateMatch(field, query)` : prédicat et rang SQL, à insérer dans la requête de la surface.
- `searchWithFallback(field, query, run)` : enchaîne les deux passes ; `run` est la requête de la surface.
- `listingIdsMatching(field, raw, kind, select)` : ids pour un listing qui garde son tri, ses filtres et son décompte (`{ id: { in: ids } }`). Plafonné à `LISTING_ID_CAP`.

## Recherche de personnes

`searchPoliticianIdsByName()` est partagée par la barre globale, l'autocomplétion, `/politiques` et la recherche avancée. Elle renvoie des ids triés ; chaque appelant hydrate ses champs puis remet l'ordre avec `orderByIds()`.

- **`Politician.searchName`** est écrite par un trigger PostgreSQL : nom complet, nom compacté (« le pen » donne aussi « lepen ») et alias. Le trigger ne recalcule que si `fullName`, `lastName`, `aliases` ou `searchName` changent, pour qu'un recalcul de masse d'une autre colonne reste léger. Ne jamais écrire `searchName` à la main : la valeur est toujours écrasée.
- **Classement** : à rang lexical égal, `prominenceScore` (0 à 1 000, voir `src/config/prominence.ts`) départage. Dans la passe approchante, la similarité pèse plus que la notoriété (`SIMILARITY_WEIGHT`) : la ressemblance au mot tapé prime.
- **Listings** : `lexicalNameWhere()` donne la passe lexicale en filtre Prisma, sans plafond, pour que total et pagination restent justes.

### Noms connus dès la frappe (palette)

La palette affiche les personnes les plus connues avant même la réponse du serveur.

- **Index** : `GET /api/search/popular` renvoie les `POPULAR_INDEX_SIZE` fiches publiées de plus forte notoriété, avec les champs que la palette affiche. Une seule URL sans paramètre, donc une seule entrée de cache CDN partagée par tous. La lecture en base est en `"use cache"` et purgée par les tags `politicians` et `affairs`. Palier de rate limit `general`, comme le journal.
- **Recherche locale** : à l'ouverture de la palette, [Orama](https://docs.orama.com/) est importé dynamiquement (rien dans le bundle des autres pages) et indexe les noms normalisés par `normalizeNameQuery`. Chaque frappe y cherche sans aller-retour : tous les mots doivent correspondre, une faute est tolérée à partir de quatre caractères, la notoriété départage.
- **Le serveur reste la source de vérité** : la réponse de `/api/search/global` remplace les résultats locaux dès qu'elle arrive, et elle seule couvre la longue traîne et les autres catégories. La sélection clavier suit le résultat choisi, pas sa position. Si l'index ne charge pas, la palette fonctionne comme avant, avec le serveur seul.

Augmenter `POPULAR_INDEX_SIZE` alourdit le téléchargement pour chaque visiteur qui ouvre la palette : la longue traîne doit rester au serveur.

### Sélecteur de la page Comparer

Le sélecteur ne propose que des titulaires d'un mandat en cours du type de la catégorie (députés, sénateurs, ministres), ou les partis et groupes actifs : quelques centaines d'entrées au plus. Il cherche donc entièrement dans le navigateur, sans moteur serveur ni Orama.

- **Index** : `GET /api/compare/search-index?cat=<catégorie>` renvoie la liste d'une seule catégorie. Cinq URL possibles, donc cinq entrées de cache CDN (palier `static`) ; la lecture en base est en `"use cache"` et purgée par tag. Sans `cat` valide, la route répond 400 : il n'existe plus d'index de toutes les fiches.
- **Chargement à la demande** : `useSearchIndex(category)` ne télécharge rien avant le premier focus du champ. Une URL de comparaison partagée (`?a=…&b=…`) n'en a pas besoin : les aperçus et les deux fiches comparées sont lus côté serveur.
- **Correspondance** : chaque mot tapé doit figurer dans le libellé normalisé par `normalizeNameQuery`, dans n'importe quel ordre ; l'ordre du serveur (notoriété, taille du parti) est conservé.
- **Règle d'appartenance** : un mandat en cours du bon type, n'importe lequel, comme `getPreview` qui valide les URL. Les deux doivent rester alignés.

## Partis et raccourcis d'intention

**Partis.** Un parti se trouve par son nom, son sigle, ou un nom usuel de `PARTY_SEARCH_ALIASES` (« fn », « lrem », « insoumis »). Les alias sont comparés en entier après normalisation : « fi » ne trouve pas « fibre ». C'est une liste éditoriale : un ajout se justifie (renommage officiel, usage courant), sans surnom péjoratif ni étiquette de coalition attribuée à un seul parti.

**Raccourcis.** `detectSearchIntent()` reconnaît, sans base, trois intentions :

| Saisie                                 | Raccourci                                                |
| -------------------------------------- | -------------------------------------------------------- |
| « candidats 2027 », « présidentielle » | Liste des candidats                                      |
| « programme bardella »                 | Fiche candidat, si la candidature est publique           |
| « condamnés RN »                       | Élus du parti, filtrés sur les condamnations définitives |

`resolveSearchShortcuts()` ne fait de requête que si une intention est reconnue, et n'affiche le raccourci que si la cible existe. Une recherche ordinaire ne coûte rien de plus.

## Journal des recherches

`POST /api/search/log` enregistre une recherche terminée dans `SearchQueryLog` : requête normalisée, surface (palette ou page), nombre de résultats, catégorie et rang du résultat ouvert.

- **Aucune donnée identifiante** : ni IP, ni session, ni user agent. La table est fermée à l'API Data (RLS, aucun privilège pour `anon` et `authenticated`).
- Même origine uniquement. Le palier de rate limit `general` s'applique, pas `search`, pour que le journal ne consomme pas le quota des requêtes.
- Un échec d'écriture répond 204 comme un succès : rien dans l'interface n'attend cet appel.
- Purge quotidienne (Inngest, `purge-search-log`) des entrées de plus de 90 jours (`SEARCH_LOG_RETENTION_DAYS`).

## Suggestions du listing Affaires

`/api/search/affaires` alimente le bandeau de `/affaires` et la recherche des filtres, sur mobile comme sur ordinateur. Le champ partage `SearchSuggestionsInput` avec le Parlement : délai de 250 ms, annulation des réponses dépassées, navigation au clavier et liens sans préchargement. Sans choix, Entrée soumet la recherche libre.

Trois familles restent dans le périmètre judiciaire : les personnes (vers leurs affaires avec le filtre exact `personne=<slug>` et les autres filtres conservés), les affaires (vers leur fiche) et les dossiers communs (vers leur procédure). La réponse est limitée à 3 personnes, 4 affaires et 3 dossiers. Elle ne contient ni description, ni peine, ni fiche non publiée. Les situations individuelles passent par `getCaseMemberSituation`, y compris pour les victimes et les témoins.

`searchAffairSuggestions` réutilise le constructeur des filtres du listing et les scopes du moteur commun. La recherche de noms s’applique aux personnes ayant une affaire dans ce périmètre, avant classement et limite : passe lexicale, puis approchante seulement si aucun nom ne correspond. Le filtre `personne` suit la pagination, le retour et les fiches voisines ; cette variante reste `noindex,follow`. Un dossier doit appartenir au répertoire public (au moins deux fiches publiées de personnes publiques), et comporter une fiche dans le périmètre filtré. Il reste une page de procédure complète lorsqu'on l'ouvre. Les saisies libres ne sont jamais mises en cache.

## Suggestions du listing Fact-checks

`/api/search/factchecks` alimente le champ de recherche de `/factchecks` avec le même `SearchSuggestionsInput`. Sans choix, Entrée ou le bouton soumettent la recherche libre (titre et déclaration), qui ne s'applique plus pendant la frappe.

Deux familles, dans le périmètre des filtres actifs (`source`, `verdict`, `politician`, `directOnly`) : les vérifications (5 au plus, titre du moteur commun, vers leur page) et les personnes (3 au plus). Une personne n'est proposée que si elle est mentionnée dans une vérification de ce périmètre, comme autrice de la déclaration quand `directOnly` est actif. Son lien ouvre `/factchecks/politique/<slug>`, la page de ses vérifications : le proxy redirige `/factchecks?politician=<slug>` vers elle en 301 et sans les autres filtres, donc un lien vers le listing filtré serait trompeur. La réponse reprend le titre, la rédaction et la date importés, sans verdict ni texte reformulé, et le parti actuel de la personne pour distinguer les homonymes.

## Suggestions de Territoires

`/api/search/territoires` alimente le champ de recherche de `/territoires` et de `/territoires/recherche`, avec le même `SearchSuggestionsInput` (champ nommé `q`). Sans choix, Entrée et le bouton ouvrent la page de résultats, qui reste une route dynamique séparée : l'accueil de la rubrique reste statique.

`suggestTerritoires` reprend la logique de `searchTerritoires` : moteur commun sur l'index `Commune_name_search_trgm_idx`, code postal ou code INSEE pour cinq caractères. La réponse est limitée à 6 communes, 3 départements et 3 régions. Les communes sont classées par pertinence puis par population ; pour un code, le code INSEE exact vient d'abord, puis les communes du code postal par population. Chaque commune porte son département, ses codes postaux et son code INSEE pour distinguer les homonymes. Les départements sans page (984, 989) sont écartés. Mesuré en production avec EXPLAIN : de 0,5 à 107 ms pour un nom, le pire cas étant « sa » (5 367 communes candidates) ; 32 ms pour un code postal, lu par balayage faute d'index sur `postalCodes`, comme sur la page de résultats.

## Suggestions du listing Patrimoine

`/api/search/declarations` alimente la recherche de `/declarations-et-patrimoine` avec le même `SearchSuggestionsInput`. Elle ne propose que des personnes publiques ayant au moins une déclaration encore publiée par la HATVP (`unpublishedAt` nul), dans le parti sélectionné. Une déclaration retirée reste listée et datée sur la fiche, mais ne suffit pas à proposer la personne. Le nom passe par `searchPoliticianIdsByName` restreint à ces personnes, 5 résultats au plus.

Une personne choisie ouvre l'onglet Patrimoine de sa fiche (`/politiques/<slug>?tab=patrimoine`). Le détail affiche le parti actuel quand il existe et l'année de la dernière déclaration publiée, ce qui distingue les homonymes sans rien ajouter aux données. Sans choix, Entrée ou le bouton filtrent le listing en gardant parti et tri. La réponse n'est jamais mise en cache.

## Suggestions du listing des votes

`/api/search/votes` alimente la recherche de `/parlement/votes`, dans la barre de filtres et dans le panneau mobile, avec le même `SearchSuggestionsInput`. Sans choix, Entrée ou le bouton appliquent la recherche libre en gardant filtres et tri. Elle ne s'applique plus pendant la frappe.

`searchScrutinSuggestions` propose 5 scrutins au plus, dans le périmètre des filtres du listing (`chamber`, `result`, `theme`, `legislature`, `type`, `filter=expliques`). Les amendements sont exclus par défaut et réintégrés dans les votes expliqués, comme dans `queryScrutins`. Le libellé est le titre public de la carte et de la page (titre explicatif approuvé, sinon titre officiel). Le détail donne la chambre et la date, ce qui sépare les lectures successives d'un même texte.

- **Correspondance** : passe lexicale du moteur commun sur le titre officiel (index `Scrutin_title_search_trgm_idx`), sans passe approchante. Le listing n'est pas encore sur le moteur commun : il cherche chaque mot par regex dans le titre, le résumé, l'impact citoyen et le titre du dossier. La suggestion exige aussi ce test sur le titre, sinon « 49.3 » (lu « 49 3 » par le moteur) ou « oeuvre » (« œ » déplié) proposeraient des scrutins absents des résultats de la même saisie validée. À retirer quand le listing passera au moteur commun.
- **Classement** : rang lexical, puis date, parmi les 200 correspondances les plus récentes. Classer toutes les correspondances d'un mot fréquent coûtait 200 à 500 ms (« loi » : 9 500 scrutins) ; avec ce plafond, moins de 200 ms au pire, 30 ms pour un mot court (mesuré le 2026-12-08).
- **Quota** : palier `autocomplete`, comme Territoires. La recherche libre du listing reste sur `search`.

## Ajouter une recherche à une page

1. **Le champ existe dans `SEARCH_FIELDS` ?** Utilise-le. Sinon, ajoute-le. Sur une table de plus de quelques milliers de lignes, crée l'index GIN trigramme dans une migration, avec la même expression caractère pour caractère :

   ```sql
   CREATE INDEX IF NOT EXISTS "MaTable_title_search_trgm_idx"
     ON "MaTable" USING gin (public.search_name_normalize("title") gin_trgm_ops);
   ```

2. **Un listing** (tri, filtres et pagination propres) : crée `src/lib/search/scopes/<domaine>.ts` avec une fonction `xIdsMatching(search)` qui appelle `listingIdsMatching()` en appliquant les règles de publication du domaine. Un fichier par domaine : le test d'architecture `mcp-public-contract-surfaces.test.ts` suit le graphe d'imports de chaque route publique, et un fichier commun y ferait entrer les autres domaines.
3. **Une autocomplétion ou une recherche classée** : `parseSearchQuery()` puis `searchWithFallback()`, avec un départage propre à la surface (date, population, notoriété).
4. **Pas de `"use cache"`** sur une fonction qui reçoit une saisie libre (voir [ARCHITECTURE](../ARCHITECTURE.md#44-stratégie-de-cache)).
5. **Vérifie le plan** avec `EXPLAIN` sur une base locale : la requête doit utiliser l'index, pas un `Seq Scan`.

À ne pas faire : `unaccent(col) ILIKE '%q%'` (non indexable), `contains` Prisma sur une colonne brute (sensible aux accents), une regex par mot, ou un nouveau moteur propre à une page.

## Tests

- Unitaires (`npm run test:run`) : `src/lib/search/__tests__/*.test.ts` (analyse de la saisie, intentions, alias de partis), `src/components/search/__tests__/popular-index.test.ts` (recherche locale), `src/hooks/__tests__/useSearchIndex.test.ts` (sélecteur Comparer) et les `route.test.ts` des routes de recherche.
- Intégration sur un PostgreSQL 17 jetable (`npm run test:db:search`, Docker requis) : les `*.integration.test.ts` vérifient le comportement réel des index, du trigger et des fonctions SQL. Le script refuse toute base qui n'est pas son conteneur local.

## Pas encore sur le moteur commun

Ces surfaces gardent leur ancienne logique et sont à migrer : listing des scrutins, recherche de communes des municipales, filtres élus et déclarations, assistant conversationnel. Une contribution qui les migre doit suivre la section « Ajouter une recherche à une page ».
