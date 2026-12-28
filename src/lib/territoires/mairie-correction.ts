import { z } from "zod";

/**
 * Sourced corrections of a town hall entered in the admin (#1662): the mayor in office when the
 * register is behind (partial election, annulment), the annulment of a municipal election, and
 * the special delegation that administers the commune until the partial election.
 * Pure: schemas and decisions. The writes are in `src/services/territoires/mairie-corrections.ts`.
 */

const INSEE = /^\d[\dAB]\d{3}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** "2026-12-12" as a UTC midnight, or null for an impossible day ("2026-02-30"). */
export function parseIsoDay(value: string): Date | null {
  if (!ISO_DATE.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return date.toISOString().slice(0, 10) === value ? date : null;
}

const isoDay = z
  .string()
  .trim()
  .refine((value) => parseIsoDay(value) !== null, { message: "Date attendue : AAAA-MM-JJ" });

const httpsUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((value) => URL.canParse(value) && new URL(value).protocol === "https:", {
    message: "Adresse https attendue",
  });

const communeId = z.string().trim().toUpperCase().regex(INSEE, "Code INSEE attendu (5 caractères)");

/**
 * Elections an annulment can name. Closed list: the label is printed as is on public pages, above
 * the mayor and the council of the current term. An earlier term has no place there.
 */
export const ELECTIONS_ANNULABLES = ["Municipales 2026"] as const;

export const remplacerMaireSchema = z
  .object({
    communeId,
    /** Slug of the profile of the mayor in office, as in /politiques/<slug>. */
    politicianSlug: z.string().trim().min(1).max(200),
    /** Day the council elected them (or they took office), from the act. */
    startDate: isoDay,
    sourceUrl: httpsUrl,
    reason: z.string().trim().min(10).max(500),
  })
  .strict();

export type RemplacerMaireInput = z.infer<typeof remplacerMaireSchema>;

export const electionAnnuleeSchema = z
  .object({
    communeId,
    electionLabel: z.enum(ELECTIONS_ANNULABLES),
    /** Court as a noun phrase, without article: "Tribunal administratif de Lille". */
    juridiction: z.string().trim().min(3).max(120),
    decisionDate: isoDay,
    definitive: z.boolean(),
    partielle: isoDay.nullable(),
    sourceUrl: httpsUrl,
    sourceLabel: z.string().trim().min(3).max(120),
  })
  .strict()
  .superRefine((body, ctx) => {
    const decision = parseIsoDay(body.decisionDate);
    const partielle = body.partielle ? parseIsoDay(body.partielle) : null;
    if (decision && partielle && partielle < decision) {
      ctx.addIssue({
        code: "custom",
        path: ["partielle"],
        message: "L'élection partielle suit la décision d'annulation",
      });
    }
  });

export type ElectionAnnuleeInput = z.infer<typeof electionAnnuleeSchema>;

/** Idempotence key: the same decision entered twice updates one event. */
export function electionAnnuleeDedupeKey(input: {
  communeId: string;
  electionLabel: string;
  decisionDate: string;
}): string {
  const election = input.electionLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return `manuel:election-annulee:${input.communeId}:${election}:${input.decisionDate}`;
}

export const delegationSpecialeSchema = z
  .object({
    communeId,
    /** Day the delegation took office, from the prefect's order. */
    startDate: isoDay,
    /** President of the delegation, as the order names them. Never shown as mayor. */
    president: z.string().trim().min(3).max(120).nullable(),
    partielle: isoDay.nullable(),
    sourceUrl: httpsUrl,
    sourceLabel: z.string().trim().min(3).max(120),
  })
  .strict()
  .superRefine((body, ctx) => {
    const start = parseIsoDay(body.startDate);
    const partielle = body.partielle ? parseIsoDay(body.partielle) : null;
    if (start && partielle && partielle < start) {
      ctx.addIssue({
        code: "custom",
        path: ["partielle"],
        message: "L'élection partielle suit l'installation de la délégation",
      });
    }
  });

export type DelegationSpecialeInput = z.infer<typeof delegationSpecialeSchema>;

/** Idempotence key: the same order entered twice updates one event. */
export function delegationSpecialeDedupeKey(input: {
  communeId: string;
  startDate: string;
}): string {
  return `manuel:delegation-speciale:${input.communeId}:${input.startDate}`;
}

/** Events of a town hall an administrator can withdraw from this screen. */
export const EVENEMENTS_MAIRIE = ["ELECTION_ANNULEE", "DELEGATION_SPECIALE"] as const;

/**
 * Whether a register row is older than the special delegation in office: the row names a mayor
 * who took office before the delegation (or gives no date), so it describes the council the
 * delegation replaced. A row dated on or after the delegation names the mayor of the partial
 * election and is judged as usual.
 */
export function isBeforeDelegation(
  delegationStart: Date | null,
  registerFunctionStart: Date | null
): boolean {
  if (!delegationStart) return false;
  if (!registerFunctionStart) return true;
  return registerFunctionStart.getTime() < delegationStart.getTime();
}

export type DelegationPlan =
  | { kind: "close"; close: string[] }
  /** A mayor took office on or after that day: the delegation would replace a later council. */
  | { kind: "before-current"; mandateId: string };

/**
 * What installing a special delegation does to the mayors in place: every one of them leaves
 * office on that day, since the delegation replaces the council they came from.
 */
export function planDelegationSpeciale(current: MaireEnPlace[], start: Date): DelegationPlan {
  const later = current.find((m) => m.startDate.getTime() >= start.getTime());
  if (later) return { kind: "before-current", mandateId: later.mandateId };
  return { kind: "close", close: current.map((m) => m.mandateId) };
}

export interface MaireEnPlace {
  mandateId: string;
  politicianId: string;
  startDate: Date;
}

export type MaireReplacementPlan =
  /**
   * Close `close`, then create the new term, or, when `keep` names the chosen person's mandate
   * already in place from the same day, keep it as the only current one.
   */
  | { kind: "replace"; close: string[]; keep: string | null }
  /** The same person alone holds the office from the same day: a second click. */
  | { kind: "duplicate"; mandateId: string }
  /** The new term would start before the one it closes: the dates are wrong somewhere. */
  | { kind: "before-current"; mandateId: string };

/**
 * What replacing the mayor does to the mandates in place: every current mayor of the commune is
 * closed on the day the new one starts. A commune can hold two current mayors in production;
 * both are closed, or the page would keep refusing to name anyone. When the chosen person is one
 * of them, from the same day, their mandate is kept and only the others are closed.
 */
export function planMaireReplacement(
  current: MaireEnPlace[],
  politicianId: string,
  start: Date
): MaireReplacementPlan {
  const match = current.find(
    (m) => m.politicianId === politicianId && m.startDate.getTime() === start.getTime()
  );
  const others = current.filter((m) => m !== match);

  const later = others.find((m) => m.startDate.getTime() > start.getTime());
  if (later) return { kind: "before-current", mandateId: later.mandateId };

  if (match && others.length === 0) return { kind: "duplicate", mandateId: match.mandateId };

  let keep: string | null = null;
  if (match) keep = match.mandateId;
  return { kind: "replace", close: others.map((m) => m.mandateId), keep };
}
