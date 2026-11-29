# Pré-rendu des onglets des fiches, 29 novembre 2026

## Audit du changement demandé

La correction est compatible avec le document pré-calculé et l'ISR existants :
`ProfileTabs` ne lit plus de donnée de requête Next pendant le rendu. Le serveur
et le premier rendu client sélectionnent `profil`. L'effet lit ensuite l'URL.
Les changements locaux et `popstate` ne déclenchent aucune navigation RSC.

Carrière, Affaires, Fact-checks et Patrimoine sont montés dans le HTML avec
`hidden` et `data-[state=inactive]:hidden`. Le véritable attribut `hidden` retire
aussi leurs descendants du parcours clavier. Aucun filtre éditorial, prédicat
d'indexation, canonical, robots ou sitemap n'est modifié.

Le résumé est rendu une seule fois, avant le contenu dans l'ordre du DOM. La
grille le positionne à droite sur bureau. Les ancres des panneaux masqués
attendent le retrait de `hidden` avant de déplacer le défilement et le focus.

## Pool de connexions

Les éléments fournis aux panneaux sont déjà construits par
`PoliticianProfileBody` à partir du même `PoliticianProfileDocument`.
`forceMount` change leur rendu HTML et leur montage client, pas la construction
du document. Les composants concernés ne lancent pas de chargement SQL ou HTTP
à leur montage. La frise installe des observateurs locaux de taille et de média.

Les lectures de snapshot, de candidature et de parcours parlementaire restent
identiques. Le singleton du pool, ses limites, les tags, les profils `cacheLife`,
la version du snapshot, `generateStaticParams` et `revalidate` sont inchangés.
Le coût SQL supplémentaire de cette modification est donc de **zéro requête
par fiche**. Cela n'est pas une garantie contre toute saturation préexistante :
le fallback des snapshots manquants et les rafraîchissements conservent leurs
coûts existants. Aucun test de charge ni reconstruction de snapshot en production
n'a été lancé pour cette correction.

## Mesures à données constantes

Trois réponses publiques ont été récupérées séquentiellement depuis le
déploiement de `main` `9a85ffa8`. Leurs éléments React et les props des composants
clients, déjà présents dans le flux RSC, ont été décodés puis rendus localement
avec les vrais composants et `renderToString`. Aucun contenu n'a été ajouté à
la base. Mesures en octets UTF-8, sans compression, sauf colonne gzip.

**Périmètre : sous-arbre des onglets uniquement**, pas une comparaison HTTP de
deux déploiements. Avant, ce sous-arbre est remplacé par le fallback vide de
Suspense lors du pré-rendu statique (hors marqueurs techniques de React). Les
données RSC existaient déjà dans la réponse, même sans ce HTML visible.

| Fiche               | Charge       | HTML des onglets avant | HTML des onglets après | Après, gzip |
| ------------------- | ------------ | ---------------------: | ---------------------: | ----------: |
| pierre-henri-dumont | Petite       |                      0 |                 31 423 |       5 596 |
| eric-coquerel       | Moyenne      |                      0 |                 87 762 |      12 627 |
| nicolas-sarkozy     | Très chargée |                      0 |                154 500 |      22 168 |

Pour repère, les réponses HTTP complètes avant modification pesaient
respectivement 189 091, 311 351 et 446 193 octets. On ne leur additionne pas
simplement les panneaux : la suppression du résumé dupliqué et le nouveau
rendu RSC changent aussi la réponse. Les chiffres du tableau ne prétendent donc
pas mesurer le poids HTTP total après déploiement.

Sur Éric Coquerel, le contenu Votes seul ajoute 21 001 octets de HTML. Il reste
non monté et accessible par son onglet après hydratation. Un lien vers
`/politiques/[slug]/votes`, sans préchargement, reste dans le HTML initial.
Les deux autres fiches n'ont pas de panneau Votes. La fiche la plus lourde de
l'échantillon reste sous 155 ko pour l'ensemble des onglets avant compression.
Ce coût HTML et l'initialisation de la frise sont acceptés pour rendre les
sections demandées lisibles dans le HTML ; ils ne sont pas un coût de connexion.

## Vérifications

- Test serveur avec les vrais composants : mandat et affaire fictifs dans des
  panneaux masqués, un seul titre « En bref ».
- Test `renderToString` puis `hydrateRoot` sur `?tab=affaires` : Profil au serveur,
  Affaires après hydratation, aucune erreur récupérable d'hydratation.
- Raccourcis, retour navigateur, paramètres et fragments conservés, onglets
  indisponibles nettoyés, absence de navigation serveur.
- Ancre déjà présente mais masquée : attente de son ouverture avant surbrillance.
- Tests existants de contraste et navigation clavier exécutés dans la CI.
- Tests des profils de cache et lectures de fiches inchangés.

La règle générale d'AGENTS.md sur les panneaux masqués est en tension avec la
demande explicite pour ces fiches. La clarification proposée est suivie dans
#1493 ; elle ne justifie pas de charger des corpus supplémentaires ou non bornés.
