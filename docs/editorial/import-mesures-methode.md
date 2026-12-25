# Importer les mesures d'un candidat : mode opératoire

Ce document dit **comment** faire entrer les mesures d'une candidature présidentielle, de la
découverte d'une source à la publication. Les règles de fond restent ailleurs et priment sur tout ce
qui suit : qui peut porter une mesure et ce qu'est une mesure dans
[`candidatures-et-mesures.md`](./candidatures-et-mesures.md), les invariants de preuve dans
[`program-import-v6-evidence-grounded.md`](./program-import-v6-evidence-grounded.md).

La méthode s'applique à l'identique à toutes les candidatures, quel que soit le parti, le rang dans
les sondages ou le volume déjà en base.

## Pourquoi ce document

Constat du 2026-12-25 : l'extraction n'était pas le maillon faible, le repérage l'était. Un candidat
à 406 mesures n'avait aucune source lue depuis un mois, alors que son site avait publié ou modifié
une quarantaine de pages. Une de ses propositions les plus commentées n'était dans aucune page
programme : il l'avait dite dans un discours, puis dans deux émissions. Quatorze candidatures
déclarées n'avaient aucune mesure. Rien ne signalait ces écarts.

## Vue d'ensemble

| Étape                  | Question                                          | Outil                                                |
| ---------------------- | ------------------------------------------------- | ---------------------------------------------------- |
| 1. Repérer             | Qu'a publié le candidat que nous n'avons pas lu ? | `npm run measures:audit-coverage`                    |
| 2. Compléter           | Qu'a-t-il dit ailleurs que sur son site ?         | recherche ciblée, chaîne vidéo officielle            |
| 3. Qualifier la source | Cette source peut-elle porter une mesure ?        | table des sources ci-dessous                         |
| 4. Extraire            | Quels engagements, dans quels mots ?              | lecture humaine ou assistée, jamais de texte inventé |
| 5. Contrôler           | Chaque ligne se recolle-t-elle à sa source ?      | audit à 100 %, `measures:audit-clarity --drafts`     |
| 6. Saisir              | Comment entrer sans doublon ?                     | `createMeasure()` en `DRAFT`, script idempotent      |
| 7. Relire et publier   | Un regard neuf confirme-t-il ?                    | `/admin/mesures?candidat=<id>`, autre jour           |

## 1. Repérer : l'audit de couverture

```bash
npm run measures:audit-coverage                               # toutes les candidatures déclarées
npm run measures:audit-coverage -- --candidat david-lisnard   # une seule, toutes les pages
npm run measures:audit-coverage -- --sortie couverture.md     # rapport dans un fichier
npm run measures:audit-coverage -- --sans-reseau              # base seule, aucun site lu
```

Lecture seule. Pour chaque candidature `DECLARE` ou `OFFICIAL`, l'audit lit les sites officiels
enregistrés dans `src/config/candidats-sources-programme.ts` (plans de site, puis liens de la page
d'accueil et des pages d'entrée, ce qui attrape les PDF) et les compare à toutes les sources déjà
enregistrées pour la candidature, révisions rejetées comprises. Il liste :

- **jamais utilisée** : une page qui n'a nourri aucune source. Pour une candidature sans mesure,
  toutes les pages ; sinon, celles datées après notre dernière lecture, ou liées depuis une page
  d'entrée quand le site ne les date pas ;
- **modifiée depuis** : une page déjà utilisée dont le plan de site annonce une date plus récente
  que notre dernière lecture.

Une page listée est une page **à lire**, pas une mesure. Beaucoup ne contiennent aucun engagement
(compte rendu de visite, hommage, archive mensuelle) : on les écarte à la lecture. Les pages
légales, formulaires, étiquettes et agendas sont filtrés pour tous les sites de la même façon.

**Limites connues.** Un site qui refuse notre robot ou ne publie ni plan de site ni liens lisibles
apparaît « aucune page lue » : on le lit à la main. Certains sites régénèrent leurs dates en bloc à
chaque déploiement ; une rafale de « modifiée depuis » à la même date se vérifie sur deux ou trois
pages avant de tout relire. Les vidéos et interviews hors site ne sont pas vues (étape 2).

**Le registre.** Une entrée s'ajoute après avoir ouvert le site et vérifié qu'il est officiel
(mentions légales qui nomment le candidat ou son association de financement, lien depuis ses
comptes, ou site déjà admis comme source primaire de la candidature). Jamais de mémoire ni par
analogie. Un site de parti se resserre avec `inclure` (préfixes de chemin) ou `contient` (mots que
le chemin doit contenir, par exemple le nom du candidat sur un site d'actualités).

**Cadence.** Une fois par semaine pour toutes les candidatures, et le lendemain de chaque
publication de programme, grand meeting ou débat télévisé. Une candidature sans site enregistré est
une tâche en soi : trouver son site officiel ou constater qu'il n'en a pas.

## 2. Compléter hors du site

Le site ne dit pas tout. Une proposition lancée à l'oral peut n'apparaître dans aucune page
programme pendant des semaines. Pour chaque candidature :

1. **Chaîne vidéo officielle** (liée depuis le site) : discours, meetings, vœux.
2. **Émissions et interviews** : la page « actualités » du site résume souvent les passages média du
   candidat. Le résumé n'est qu'un pointeur : on remonte à la vidéo ou au texte du média.
3. **Thèmes du débat absents de la fiche** : quand la presse ou un autre candidat discute d'une
   proposition du candidat et que la fiche n'en dit rien, recherche ciblée « nom du candidat +
   sujet » pour trouver ses propres mots. Un thème vide n'est pas à remplir par principe : peu
   de mesures sur un sujet est en soi une information. Il se vérifie, il ne se comble pas.

## 3. Qualifier la source

| Source                                                      | `sourceKind`            | `tier`      | Repère                              |
| ----------------------------------------------------------- | ----------------------- | ----------- | ----------------------------------- |
| Programme officiel (PDF, livret) du candidat                | `PROGRAMME_CANDIDAT`    | `PRIMARY`   | `page`                              |
| Page programme ou propositions du site de campagne          | `PROPOSITIONS_CANDIDAT` | `PRIMARY`   | aucun                               |
| Document de parti porté par le candidat                     | `PROGRAMME_PARTI`       | `PRIMARY`   | `page`, attribution `PARTY_PROGRAM` |
| Discours, meeting, vœux (vidéo ou transcription officielle) | `DISCOURS_CAMPAGNE`     | `PRIMARY`   | `startAtSeconds`                    |
| Débat télévisé                                              | `DEBAT_TELEVISE`        | `PRIMARY`   | `startAtSeconds`                    |
| Interview radio, télé ou presse, dans les mots du candidat  | `INTERVIEW_PRESSE`      | `PRIMARY`   | `startAtSeconds` pour une vidéo     |
| Article qui rapporte sans citer                             | `ARTICLE_PRESSE`        | `SECONDARY` | justification écrite obligatoire    |

Trois cas reviennent souvent :

- **Page de campagne à la troisième personne** (foire aux questions, « le candidat propose… »,
  résumé d'interview). Elle est assumée par le candidat, mais la paraphrase de son équipe n'est
  pas ses mots. On remonte à la source qu'elle cite (discours, émission) et c'est elle qu'on
  enregistre. Si la page ne cite rien et énonce une proposition nette, elle vaut
  `PROPOSITIONS_CANDIDAT`.
- **Article republié par le candidat** : ce qui est entre guillemets compte comme ses mots, la
  paraphrase du journaliste non (voir la doctrine, « Article republié »).
- **Un proche du candidat** (porte-parole, vice-président du parti) n'engage pas le candidat. Ses
  précisions vont au mieux dans `details`, avec leur source, jamais dans le texte de la mesure.

Une source par mesure suffit si elle est primaire. Plusieurs sources d'un même engagement se
rattachent à la même mesure, pas à des mesures distinctes.

## 4. Extraire

Pour chaque source retenue, une lecture complète, pas un survol des titres.

- **Une mesure = un engagement.** Une phrase qui en porte trois donne trois mesures si chacune se
  vérifie seule. Un intitulé de programme suivi d'un paragraphe qui détaille le même engagement
  donne une mesure, le paragraphe va dans `details`.
- **Les cinq registres** de la doctrine : valeur, diagnostic et déclaration générale restent dehors ;
  objectif chiffré ou cible vérifiable entre en `OBJECTIF_SANS_CHIFFRE` ou `CHIFFREE` ; mesure
  concrète entre pleinement. En cas de doute : cette phrase engage-t-elle une action ou une cible
  vérifiable ?
- **Les mots du candidat.** Le texte reprend l'intitulé ou la phrase de la source. Une phrase orale
  se nettoie de ses hésitations sans rien ajouter ; ce que la source ne dit pas ne se complète pas.
  Si un texte doit être raccourci ou rendu lisible seul (questions de clarté de la doctrine), la
  personne qui relit écrit la version finale.
- **Chiffres et échéances** recopiés avec leur unité et leur période. Deux sources du même candidat
  qui divergent (montant, date) ne se fusionnent pas : on garde la source programmatique et on
  signale l'écart à la relecture.
- **Thème** selon la logique des ministères, jamais selon le volume du thème.
- **Doublons** : avant d'écrire, comparer à toutes les mesures de la candidature, tous statuts
  confondus. Même engagement plus précis ou plus récent : nouvelle révision de la mesure existante
  (`draftMeasureRevision()`), pas une seconde mesure. Engagement abandonné ou contredit par une
  source plus récente : nouvelle révision ou retrait sourcé (`withdrawMeasure()`).

L'extraction peut être assistée par un modèle (classification, repérage des phrases d'engagement).
Le modèle propose des extraits de la source ; il ne rédige jamais le texte d'une mesure
(AGENTS.md, principe 6).

## 5. Contrôler avant toute écriture

Un fichier de travail (JSON ou tableau) liste chaque mesure candidate : texte, `details`, thème,
précision, `sourceKind`, URL, page ou minutage, date de la source. Avant toute écriture en base :

- **audit à 100 %** : chaque texte est retrouvé dans la source (recherche de la phrase dans le PDF,
  la page ou la transcription, minutage vérifié sur la vidéo), avec la bonne date et la bonne
  attribution ;
- **doublons** revérifiés contre la base, pas contre la mémoire de la session ;
- `npm run measures:audit-clarity -- --drafts` après la saisie : chaque alerte est une question.

## 6. Saisir

- Toujours par `createMeasure()` (`src/lib/measures/transitions.ts`) : `DRAFT`, au moins une source,
  aucune publication possible hors relecture.
- Script jetable dans `scripts/.local/` (ignoré par git), qui lit le fichier de travail. Essai à
  blanc par défaut, écriture seulement avec `--apply`. Idempotent : une mesure dont le texte existe
  déjà pour la candidature est sautée.
- `extractionMethod` : `MANUAL` pour une saisie humaine, `AI_ASSISTED` quand un modèle a repéré les
  extraits. `extractorVersion` décrit le lot en clair (« site X 2026-12-25, extraction et audit »)
  pour qu'on retrouve plus tard d'où vient une série.
- `validFrom` et `publishedAt` de la source = date de publication de la source, pas date de saisie.
- Afficher l'hôte de la base cible avant toute écriture et attendre une confirmation humaine.

## 7. Relire et publier

- **Un autre jour que l'extraction**, depuis `/admin/mesures?candidat=<id de la candidature>`.
- Liste de contrôle de la doctrine : la source primaire existe et dit bien cela, le texte est
  attribuable, la précision est juste, aucun qualificatif posé à la légère.
- Publication par lot dans l'admin. Pour une candidature dont c'est la première mesure, vérifier
  les deux interrupteurs de `/admin/candidats` (« Fiche publique », « Programme »), sans quoi les
  mesures publiées restent invisibles.
- Relancer `npm run measures:audit-coverage -- --candidat <slug>` : les pages traitées sortent du
  rapport. Une page lue et écartée parce qu'elle ne contient rien y reste : c'est le prix d'un audit
  qui n'écrit rien.

## Modèle de consigne pour une session assistée

À adapter par candidature. Le brief qui l'accompagne donne la liste des pages issue de l'audit et
les sources hors site trouvées à l'étape 2.

```text
Tâche : compléter en DRAFT les mesures de <candidat> (présidentielle 2027) à partir de ses
sources officielles, selon docs/editorial/import-mesures-methode.md.

1. git pull sur main. Affiche l'hôte de DATABASE_URL (sans mot de passe), attends mon OK.
2. npm run measures:audit-coverage -- --candidat <slug> : liste des pages à lire.
3. Lis en base toutes les mesures de la candidature <id>, tous statuts, pour les doublons.
4. Lis chaque page et chaque source hors site du brief en entier. Pour chaque engagement :
   texte dans les mots de la source, details, thème, précision, sourceKind, URL, page ou
   minutage, date. Écarte valeurs, diagnostics, déclarations générales et paraphrases de tiers.
5. Écris scripts/.local/<slug>-<date>.json, montre-le en tableau court, attends ma validation.
6. Après OK : script scripts/.local/<slug>-create-drafts.ts, createMeasure() en DRAFT, essai à
   blanc puis --apply, idempotent. Rien publié, aucun fichier de code modifié, aucune PR.
7. Donne le lien /admin/mesures?candidat=<id>, le nombre de DRAFT créés, les révisions
   proposées sur des mesures existantes et les écarts entre sources à trancher.
```
