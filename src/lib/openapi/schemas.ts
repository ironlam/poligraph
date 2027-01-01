/**
 * OpenAPI Schema Definitions
 * Reusable schemas for API documentation
 *
 * @openapi
 * components:
 *   schemas:
 *     Pagination:
 *       type: object
 *       properties:
 *         page:
 *           type: integer
 *           example: 1
 *         limit:
 *           type: integer
 *           example: 20
 *         total:
 *           type: integer
 *           example: 150
 *         totalPages:
 *           type: integer
 *           example: 8
 *
 *     PartySummary:
 *       type: object
 *       properties:
 *         shortName:
 *           type: string
 *           example: "LR"
 *         name:
 *           type: string
 *           example: "Les Républicains"
 *         color:
 *           type: string
 *           nullable: true
 *           example: "#0066CC"
 *
 *     CurrentParty:
 *       type: object
 *       nullable: true
 *       properties:
 *         id:
 *           type: string
 *           format: cuid
 *         poligraphId:
 *           type: string
 *           nullable: true
 *           example: "PT-000001"
 *           description: Identifiant public stable, à privilégier pour citer ou joindre (voir /docs/api#poligraphid).
 *         name:
 *           type: string
 *           example: "Les Républicains"
 *         shortName:
 *           type: string
 *           example: "LR"
 *         color:
 *           type: string
 *           nullable: true
 *           example: "#0066CC"
 *
 *     PoliticianSummary:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: cuid
 *         poligraphId:
 *           type: string
 *           nullable: true
 *           example: "PG-000062"
 *           description: Identifiant public stable, à privilégier pour citer ou joindre (voir /docs/api#poligraphid).
 *         slug:
 *           type: string
 *           example: "jean-dupont"
 *         fullName:
 *           type: string
 *           example: "Jean Dupont"
 *         photoUrl:
 *           type: string
 *           nullable: true
 *         currentParty:
 *           $ref: '#/components/schemas/PartySummary'
 *
 *     Politician:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: cuid
 *         poligraphId:
 *           type: string
 *           nullable: true
 *           example: "PG-000062"
 *           description: Identifiant public stable, à privilégier pour citer ou joindre (voir /docs/api#poligraphid).
 *         slug:
 *           type: string
 *           example: "jean-dupont"
 *         fullName:
 *           type: string
 *           example: "Jean Dupont"
 *         firstName:
 *           type: string
 *           example: "Jean"
 *         lastName:
 *           type: string
 *           example: "Dupont"
 *         civility:
 *           type: string
 *           enum: [M, MME]
 *           nullable: true
 *         birthDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         deathDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         birthPlace:
 *           type: string
 *           nullable: true
 *         photoUrl:
 *           type: string
 *           nullable: true
 *         currentParty:
 *           $ref: '#/components/schemas/CurrentParty'
 *
 *     Mandate:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: cuid
 *         poligraphId:
 *           type: string
 *           nullable: true
 *           example: "MA-000542"
 *           description: Identifiant public stable, à privilégier pour citer ou joindre (voir /docs/api#poligraphid).
 *         type:
 *           type: string
 *           enum: [DEPUTE, SENATEUR, DEPUTE_EUROPEEN, PRESIDENT_REPUBLIQUE, PREMIER_MINISTRE, MINISTRE, SECRETAIRE_ETAT, MINISTRE_DELEGUE, PRESIDENT_REGION, VICE_PRESIDENT_REGION, PRESIDENT_DEPARTEMENT, VICE_PRESIDENT_DEPARTEMENT, MAIRE, ADJOINT_MAIRE, CONSEILLER_REGIONAL, CONSEILLER_DEPARTEMENTAL, CONSEILLER_MUNICIPAL, PRESIDENT_PARTI, OTHER]
 *         title:
 *           type: string
 *         institution:
 *           type: string
 *           nullable: true
 *         constituency:
 *           type: string
 *           nullable: true
 *         startDate:
 *           type: string
 *           format: date-time
 *         startDatePublicationStatus:
 *           type: string
 *           enum: [AVAILABLE, UNVERIFIED]
 *           description: Indique si la date de début peut être présentée comme vérifiée publiquement.
 *         endDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         isCurrent:
 *           type: boolean
 *
 *     Declaration:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: cuid
 *         type:
 *           type: string
 *           enum: [PATRIMOINE, INTERETS]
 *         year:
 *           type: integer
 *           example: 2024
 *         url:
 *           type: string
 *           format: uri
 *           nullable: true
 *         unpublishedAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *           description: Date à laquelle la synchronisation a constaté que la HATVP ne publie plus la déclaration. Null tant qu'elle est publiée.
 *
 *     PoliticianDetails:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: cuid
 *         poligraphId:
 *           type: string
 *           nullable: true
 *           example: "PG-000062"
 *           description: Identifiant public stable, à privilégier pour citer ou joindre (voir /docs/api#poligraphid).
 *         slug:
 *           type: string
 *         fullName:
 *           type: string
 *         firstName:
 *           type: string
 *         lastName:
 *           type: string
 *         civility:
 *           type: string
 *           enum: [M, MME]
 *           nullable: true
 *         birthDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         deathDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         birthPlace:
 *           type: string
 *           nullable: true
 *         photoUrl:
 *           type: string
 *           nullable: true
 *         currentParty:
 *           $ref: '#/components/schemas/CurrentParty'
 *         mandates:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/Mandate'
 *         declarations:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/Declaration'
 *         affairsCount:
 *           type: integer
 *           description: Nombre d'affaires publiées impliquant la personne, tous rôles confondus.
 *         adverseAffairsCount:
 *           type: integer
 *           description: "Affaires comptées à charge : implication directe, ordre pénal, condamnation ou procédure validée par un juge."
 *         affairsMentionedCount:
 *           type: integer
 *           description: Affaires où la personne est simplement mentionnée.
 *         affairsVictimOrPlaintiffCount:
 *           type: integer
 *           description: Affaires où la personne est victime ou plaignante.
 *         favorableOutcomeCount:
 *           type: integer
 *           description: Affaires closes sans condamnation (relaxe, acquittement, non-lieu, classement, prescription).
 *
 *     Source:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: cuid
 *         url:
 *           type: string
 *           format: uri
 *         title:
 *           type: string
 *         publisher:
 *           type: string
 *           nullable: true
 *         publishedAt:
 *           type: string
 *           format: date-time
 *           nullable: true
 *
 *     Affair:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: cuid
 *         poligraphId:
 *           type: string
 *           nullable: true
 *           example: "AF-000042"
 *           description: Identifiant public stable, à privilégier pour citer ou joindre (voir /docs/api#poligraphid).
 *         slug:
 *           type: string
 *         title:
 *           type: string
 *         description:
 *           type: string
 *         status:
 *           type: string
 *           enum: [PLAINTE_DEPOSEE, SIGNALEMENT_PARQUET, ENQUETE_PRELIMINAIRE, INSTRUCTION, INSTRUCTION_CLOTUREE_SANS_MISE_EN_EXAMEN, MISE_EN_EXAMEN, RENVOI_TRIBUNAL, PROCES_EN_COURS, CONDAMNATION_PREMIERE_INSTANCE, APPEL_EN_COURS, CONDAMNATION_EN_APPEL, POURVOI_EN_CASSATION, CONDAMNATION_DEFINITIVE, RELAXE, ACQUITTEMENT, NON_LIEU, PRESCRIPTION, CLASSEMENT_SANS_SUITE]
 *         category:
 *           type: string
 *           enum: [CORRUPTION, CORRUPTION_PASSIVE, TRAFIC_INFLUENCE, PRISE_ILLEGALE_INTERETS, FAVORITISME, DETOURNEMENT_FONDS_PUBLICS, FRAUDE_FISCALE, BLANCHIMENT, ABUS_BIENS_SOCIAUX, ABUS_CONFIANCE, EMPLOI_FICTIF, FINANCEMENT_ILLEGAL_CAMPAGNE, FINANCEMENT_ILLEGAL_PARTI, HARCELEMENT_MORAL, HARCELEMENT_SEXUEL, AGRESSION_SEXUELLE, VIOLENCE, MENACE, DIFFAMATION, INJURE, INCITATION_HAINE, FAUX_ET_USAGE_FAUX, RECEL, CONFLIT_INTERETS, AUTRE]
 *         involvement:
 *           type: string
 *           enum: [DIRECT, INDIRECT, MENTIONED_ONLY, VICTIM, PLAINTIFF]
 *         factsDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         startDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         verdictDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         sentence:
 *           type: string
 *           nullable: true
 *         appeal:
 *           type: boolean
 *         semantics:
 *           type: object
 *           description: Sémantique éditoriale canonique. Les champs de statut/certitude ne doivent être attribués au politique que si statusAppliesToPolitician=true.
 *           properties:
 *             involvementLabel:
 *               type: string
 *             statusLabel:
 *               type: string
 *             statusDescription:
 *               type: string
 *             categoryLabel:
 *               type: string
 *             statusAppliesToPolitician:
 *               type: boolean
 *             procedureStatus:
 *               type: string
 *               description: Statut de la procédure. Peut concerner un tiers, jamais à attribuer seul à la personnalité.
 *             personalStatus:
 *               type: string
 *               nullable: true
 *               description: Statut attribué à la personnalité mise en cause. Null pour un témoin, une mention, une victime ou un plaignant ; ne signifie ni relaxe ni non-lieu.
 *             personalStatusLabel:
 *               type: string
 *               nullable: true
 *             needsPresumption:
 *               type: boolean
 *             certaintyLevel:
 *               type: string
 *               enum: [ETABLI, PRONONCE, EN_COURS, CLOS_SANS_CHARGE, CLOS_FAVORABLE]
 *               nullable: true
 *             certaintyLabel:
 *               type: string
 *               nullable: true
 *             judicialMaturity:
 *               type: string
 *               enum: [CONDAMNATION, PROCEDURE_VALIDEE, ENQUETE, INSTRUCTION_CLOSE, CLOSE_SANS_CONDAMNATION]
 *             judicialMaturityLabel:
 *               type: string
 *             countedInAdverseAggregates:
 *               type: boolean
 *               description: "Vrai si l'affaire entre dans les compteurs à charge : implication directe, ordre pénal, condamnation ou procédure validée par un juge."
 *         politician:
 *           $ref: '#/components/schemas/PoliticianSummary'
 *         partyAtTime:
 *           nullable: true
 *           allOf:
 *             - $ref: '#/components/schemas/PartySummary'
 *         sources:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/Source'
 *
 *     FactCheck:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: cuid
 *         poligraphId:
 *           type: string
 *           nullable: true
 *           example: "FC-000542"
 *           description: Identifiant public stable, à privilégier pour citer ou joindre (voir /docs/api#poligraphid).
 *         slug:
 *           type: string
 *           nullable: true
 *         claimText:
 *           type: string
 *         claimant:
 *           type: string
 *           nullable: true
 *         title:
 *           type: string
 *         verdict:
 *           type: string
 *         verdictRating:
 *           type: string
 *           enum: [TRUE, MOSTLY_TRUE, HALF_TRUE, MISLEADING, OUT_OF_CONTEXT, MOSTLY_FALSE, FALSE, UNVERIFIABLE]
 *         source:
 *           type: string
 *         sourceUrl:
 *           type: string
 *           format: uri
 *         publishedAt:
 *           type: string
 *           format: date-time
 *         claimDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         politicians:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/PoliticianSummary'
 *
 *     Scrutin:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: cuid
 *         poligraphId:
 *           type: string
 *           nullable: true
 *           example: "SC-000542"
 *           description: Identifiant public stable, à privilégier pour citer ou joindre (voir /docs/api#poligraphid).
 *         externalId:
 *           type: string
 *         title:
 *           type: string
 *         votingDate:
 *           type: string
 *           format: date-time
 *         legislature:
 *           type: integer
 *           example: 16
 *         votesFor:
 *           type: integer
 *         votesAgainst:
 *           type: integer
 *         votesAbstain:
 *           type: integer
 *         result:
 *           type: string
 *           enum: [ADOPTED, REJECTED]
 *         sourceUrl:
 *           type: string
 *           format: uri
 *           nullable: true
 *
 *     Vote:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: cuid
 *         position:
 *           type: string
 *           enum: [POUR, CONTRE, ABSTENTION, NON_VOTANT, ABSENT]
 *         scrutin:
 *           $ref: '#/components/schemas/Scrutin'
 *
 *     VoteStats:
 *       type: object
 *       properties:
 *         total:
 *           type: integer
 *         pour:
 *           type: integer
 *         contre:
 *           type: integer
 *         abstention:
 *           type: integer
 *         nonVotant:
 *           type: integer
 *         eligibleScrutins:
 *           type: integer
 *           nullable: true
 *         scrutinsSansVoteEnregistre:
 *           type: integer
 *           nullable: true
 *           description: Scrutins éligibles sans ligne Vote enregistrée. Ne prouve pas une absence physique.
 *         participationRate:
 *           type: number
 *           format: float
 *           nullable: true
 *         participationStatus:
 *           type: string
 *           enum: [AVAILABLE, SOURCE_INSUFFICIENT, COMPUTATION_INCOMPLETE]
 *
 *     SearchResult:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: cuid
 *         fullName:
 *           type: string
 *         slug:
 *           type: string
 *         photoUrl:
 *           type: string
 *           nullable: true
 *         party:
 *           type: string
 *           nullable: true
 *         partyColor:
 *           type: string
 *           nullable: true
 *         mandate:
 *           type: string
 *           nullable: true
 *
 *     Party:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: cuid
 *         poligraphId:
 *           type: string
 *           nullable: true
 *           example: "PT-000001"
 *           description: Identifiant public stable, à privilégier pour citer ou joindre (voir /docs/api#poligraphid).
 *         slug:
 *           type: string
 *           nullable: true
 *           example: "les-republicains"
 *         name:
 *           type: string
 *           example: "Les Républicains"
 *         shortName:
 *           type: string
 *           example: "LR"
 *         color:
 *           type: string
 *           nullable: true
 *           example: "#0066CC"
 *         politicalPosition:
 *           type: string
 *           enum: [FAR_LEFT, LEFT, CENTER_LEFT, CENTER, CENTER_RIGHT, RIGHT, FAR_RIGHT]
 *           nullable: true
 *         logoUrl:
 *           type: string
 *           nullable: true
 *         foundedDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         dissolvedDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         website:
 *           type: string
 *           nullable: true
 *         memberCount:
 *           type: integer
 *           description: Nombre de membres actuels
 *
 *     PartyDetails:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: cuid
 *         poligraphId:
 *           type: string
 *           nullable: true
 *           example: "PT-000001"
 *           description: Identifiant public stable, à privilégier pour citer ou joindre (voir /docs/api#poligraphid).
 *         publicId:
 *           type: string
 *           nullable: true
 *           deprecated: true
 *           description: Ancien nom de poligraphId, conservé pour compatibilité. Utilisez poligraphId.
 *         slug:
 *           type: string
 *           nullable: true
 *         name:
 *           type: string
 *         shortName:
 *           type: string
 *         color:
 *           type: string
 *           nullable: true
 *         politicalPosition:
 *           type: string
 *           enum: [FAR_LEFT, LEFT, CENTER_LEFT, CENTER, CENTER_RIGHT, RIGHT, FAR_RIGHT]
 *           nullable: true
 *         logoUrl:
 *           type: string
 *           nullable: true
 *         description:
 *           type: string
 *           nullable: true
 *         foundedDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         dissolvedDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         ideology:
 *           type: string
 *           nullable: true
 *         headquarters:
 *           type: string
 *           nullable: true
 *         website:
 *           type: string
 *           nullable: true
 *         memberCount:
 *           type: integer
 *         members:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               id:
 *                 type: string
 *               poligraphId:
 *                 type: string
 *                 nullable: true
 *                 example: "PG-000062"
 *                 description: Identifiant public stable, à privilégier pour citer ou joindre (voir /docs/api#poligraphid).
 *               slug:
 *                 type: string
 *               fullName:
 *                 type: string
 *               photoUrl:
 *                 type: string
 *                 nullable: true
 *               currentMandate:
 *                 type: object
 *                 nullable: true
 *                 properties:
 *                   type:
 *                     type: string
 *                   title:
 *                     type: string
 *               affairsCount:
 *                 type: integer
 *         externalIds:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               source:
 *                 type: string
 *               externalId:
 *                 type: string
 *               url:
 *                 type: string
 *                 nullable: true
 *         predecessor:
 *           type: object
 *           nullable: true
 *           properties:
 *             id:
 *               type: string
 *             poligraphId:
 *               type: string
 *               nullable: true
 *               example: "PT-000012"
 *               description: Identifiant public stable, à privilégier pour citer ou joindre (voir /docs/api#poligraphid).
 *             slug:
 *               type: string
 *             name:
 *               type: string
 *             shortName:
 *               type: string
 *         successors:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               id:
 *                 type: string
 *               poligraphId:
 *                 type: string
 *                 nullable: true
 *                 example: "PT-000034"
 *                 description: Identifiant public stable, à privilégier pour citer ou joindre (voir /docs/api#poligraphid).
 *               slug:
 *                 type: string
 *               name:
 *                 type: string
 *               shortName:
 *                 type: string
 *
 *     MandateSummary:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: cuid
 *         poligraphId:
 *           type: string
 *           nullable: true
 *           example: "MA-000542"
 *           description: Identifiant public stable, à privilégier pour citer ou joindre (voir /docs/api#poligraphid).
 *         type:
 *           type: string
 *           enum: [DEPUTE, SENATEUR, DEPUTE_EUROPEEN, PRESIDENT_REPUBLIQUE, PREMIER_MINISTRE, MINISTRE, SECRETAIRE_ETAT, MINISTRE_DELEGUE, PRESIDENT_REGION, VICE_PRESIDENT_REGION, PRESIDENT_DEPARTEMENT, VICE_PRESIDENT_DEPARTEMENT, MAIRE, ADJOINT_MAIRE, CONSEILLER_REGIONAL, CONSEILLER_DEPARTEMENTAL, CONSEILLER_MUNICIPAL, PRESIDENT_PARTI, OTHER]
 *         title:
 *           type: string
 *         institution:
 *           type: string
 *         role:
 *           type: string
 *           nullable: true
 *         constituency:
 *           type: string
 *           nullable: true
 *         departmentCode:
 *           type: string
 *           nullable: true
 *         startDate:
 *           type: string
 *           format: date-time
 *         startDatePublicationStatus:
 *           type: string
 *           enum: [AVAILABLE, UNVERIFIED]
 *           description: Indique si la date de début peut être présentée comme vérifiée publiquement.
 *         endDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         isCurrent:
 *           type: boolean
 *         politician:
 *           type: object
 *           properties:
 *             id:
 *               type: string
 *             poligraphId:
 *               type: string
 *               nullable: true
 *               example: "PG-000062"
 *               description: Identifiant public stable, à privilégier pour citer ou joindre (voir /docs/api#poligraphid).
 *             slug:
 *               type: string
 *             fullName:
 *               type: string
 *             photoUrl:
 *               type: string
 *               nullable: true
 *
 *     ElectionSummary:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: cuid
 *         poligraphId:
 *           type: string
 *           nullable: true
 *           example: "EL-000003"
 *           description: Identifiant public stable, à privilégier pour citer ou joindre (voir /docs/api#poligraphid).
 *         slug:
 *           type: string
 *           example: "municipales-2026"
 *         type:
 *           type: string
 *           enum: [PRESIDENTIELLE, LEGISLATIVES, SENATORIALES, MUNICIPALES, DEPARTEMENTALES, REGIONALES, EUROPEENNES, REFERENDUM]
 *         title:
 *           type: string
 *         shortTitle:
 *           type: string
 *           nullable: true
 *         status:
 *           type: string
 *           enum: [UPCOMING, REGISTRATION, CANDIDACIES, CAMPAIGN, ROUND_1, BETWEEN_ROUNDS, ROUND_2, COMPLETED]
 *         scope:
 *           type: string
 *           enum: [NATIONAL, REGIONAL, DEPARTMENTAL, MUNICIPAL, EUROPEAN]
 *         suffrage:
 *           type: string
 *           enum: [DIRECT, INDIRECT]
 *         round1Date:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         round2Date:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         dateConfirmed:
 *           type: boolean
 *         totalSeats:
 *           type: integer
 *           nullable: true
 *         candidacyCount:
 *           type: integer
 *           description: Nombre de candidatures enregistrées
 *
 *     ElectionDetails:
 *       type: object
 *       properties:
 *         id:
 *           type: string
 *           format: cuid
 *         poligraphId:
 *           type: string
 *           nullable: true
 *           example: "EL-000003"
 *           description: Identifiant public stable, à privilégier pour citer ou joindre (voir /docs/api#poligraphid).
 *         publicId:
 *           type: string
 *           nullable: true
 *           deprecated: true
 *           description: Ancien nom de poligraphId, conservé pour compatibilité. Utilisez poligraphId.
 *         slug:
 *           type: string
 *         type:
 *           type: string
 *           enum: [PRESIDENTIELLE, LEGISLATIVES, SENATORIALES, MUNICIPALES, DEPARTEMENTALES, REGIONALES, EUROPEENNES, REFERENDUM]
 *         title:
 *           type: string
 *         shortTitle:
 *           type: string
 *           nullable: true
 *         description:
 *           type: string
 *           nullable: true
 *         status:
 *           type: string
 *           enum: [UPCOMING, REGISTRATION, CANDIDACIES, CAMPAIGN, ROUND_1, BETWEEN_ROUNDS, ROUND_2, COMPLETED]
 *         scope:
 *           type: string
 *           enum: [NATIONAL, REGIONAL, DEPARTMENTAL, MUNICIPAL, EUROPEAN]
 *         suffrage:
 *           type: string
 *           enum: [DIRECT, INDIRECT]
 *         totalSeats:
 *           type: integer
 *           nullable: true
 *         round1Date:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         round2Date:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         dateConfirmed:
 *           type: boolean
 *         registrationDeadline:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         candidacyDeadline:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         campaignStartDate:
 *           type: string
 *           format: date-time
 *           nullable: true
 *         decreeUrl:
 *           type: string
 *           nullable: true
 *         sourceUrl:
 *           type: string
 *           nullable: true
 *         candidacies:
 *           type: object
 *           required: [data, pagination]
 *           description: Page de candidatures. La collection complète se parcourt avec page et limit.
 *           properties:
 *             data:
 *               type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   id:
 *                     type: string
 *                   candidateName:
 *                     type: string
 *                   partyLabel:
 *                     type: string
 *                     nullable: true
 *                   constituencyName:
 *                     type: string
 *                     nullable: true
 *                   isElected:
 *                     type: boolean
 *                   round1Votes:
 *                     type: integer
 *                     nullable: true
 *                   round1Pct:
 *                     type: number
 *                     nullable: true
 *                   round2Votes:
 *                     type: integer
 *                     nullable: true
 *                   round2Pct:
 *                     type: number
 *                     nullable: true
 *                   politician:
 *                     type: object
 *                     nullable: true
 *                     properties:
 *                       id:
 *                         type: string
 *                       poligraphId:
 *                         type: string
 *                         nullable: true
 *                         example: "PG-000062"
 *                         description: Identifiant public stable, à privilégier pour citer ou joindre (voir /docs/api#poligraphid).
 *                       slug:
 *                         type: string
 *                       fullName:
 *                         type: string
 *                       photoUrl:
 *                         type: string
 *                         nullable: true
 *                   party:
 *                     type: object
 *                     nullable: true
 *                     properties:
 *                       id:
 *                         type: string
 *                       poligraphId:
 *                         type: string
 *                         nullable: true
 *                         example: "PT-000001"
 *                         description: Identifiant public stable, à privilégier pour citer ou joindre (voir /docs/api#poligraphid).
 *                       slug:
 *                         type: string
 *                       shortName:
 *                         type: string
 *                       color:
 *                         type: string
 *                         nullable: true
 *             pagination:
 *               $ref: '#/components/schemas/Pagination'
 *         rounds:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               round:
 *                 type: integer
 *               date:
 *                 type: string
 *                 format: date-time
 *               registeredVoters:
 *                 type: integer
 *                 nullable: true
 *               actualVoters:
 *                 type: integer
 *                 nullable: true
 *               participationRate:
 *                 type: number
 *                 nullable: true
 *               blankVotes:
 *                 type: integer
 *                 nullable: true
 *               nullVotes:
 *                 type: integer
 *                 nullable: true
 *
 *     PresidentialMeasureSource:
 *       type: object
 *       description: Source publiée d'une mesure. Une source PRIMARY émane du candidat ou de son parti.
 *       properties:
 *         sourceKind:
 *           type: string
 *           enum: [PROGRAMME_PARTI, PROGRAMME_CANDIDAT, PROPOSITIONS_CANDIDAT, DISCOURS_CAMPAGNE, DEBAT_TELEVISE, DISCOURS_AN, DISCOURS_SENAT, INTERVIEW_PRESSE, ARTICLE_PRESSE, PROPOSITION_LOI]
 *         tier:
 *           type: string
 *           enum: [PRIMARY, SECONDARY]
 *         url:
 *           type: string
 *           format: uri
 *         page:
 *           type: string
 *           nullable: true
 *           description: Page ou passage dans le document source, en texte libre
 *         publishedAt:
 *           type: string
 *           format: date-time
 *
 *     PresidentialMeasure:
 *       type: object
 *       description: Mesure de programme publiée, dans sa version relue. Donnée traitée par Poligraph, soumise aux conditions de réutilisation (https://poligraph.fr/docs/api#licence).
 *       properties:
 *         measureId:
 *           type: string
 *           format: cuid
 *         slug:
 *           type: string
 *         publicUrl:
 *           type: string
 *           description: Chemin de la fiche de la mesure sur poligraph.fr
 *           example: "/elections/presidentielle-2027/mesures/exemple"
 *         publishedRevisionId:
 *           type: string
 *           format: cuid
 *           description: Version publiée de la mesure. Change quand le texte est corrigé.
 *         text:
 *           type: string
 *         precision:
 *           type: object
 *           description: Champ déprécié, voir meta.precisionField
 *           properties:
 *             code:
 *               type: string
 *               enum: [CHIFFREE, OBJECTIF_SANS_CHIFFRE]
 *               nullable: true
 *             label:
 *               type: string
 *               nullable: true
 *         theme:
 *           type: object
 *           properties:
 *             code:
 *               type: string
 *               example: "SANTE"
 *             label:
 *               type: string
 *             slug:
 *               type: string
 *             publicUrl:
 *               type: string
 *         attribution:
 *           type: object
 *           description: PERSONAL si le candidat a formulé la mesure lui-même, PARTY_PROGRAM si elle vient du programme de son parti
 *           properties:
 *             code:
 *               type: string
 *               enum: [PERSONAL, PARTY_PROGRAM]
 *             label:
 *               type: string
 *         candidacy:
 *           type: object
 *           properties:
 *             candidacyId:
 *               type: string
 *               format: cuid
 *             candidateName:
 *               type: string
 *             politicianSlug:
 *               type: string
 *               nullable: true
 *             publicUrl:
 *               type: string
 *               nullable: true
 *         sources:
 *           type: array
 *           items:
 *             $ref: '#/components/schemas/PresidentialMeasureSource'
 *         subtopics:
 *           type: array
 *           items:
 *             type: object
 *             properties:
 *               slug:
 *                 type: string
 *               label:
 *                 type: string
 *         withdrawal:
 *           type: object
 *           nullable: true
 *           description: Renseigné quand le candidat a retiré la mesure
 *           properties:
 *             withdrawnAt:
 *               type: string
 *               format: date-time
 *             sourceUrl:
 *               type: string
 *               nullable: true
 *             sourceLabel:
 *               type: string
 *               nullable: true
 *
 *     Error:
 *       type: object
 *       properties:
 *         error:
 *           type: string
 *           example: "Erreur serveur"
 */

export {};
