"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ELECTIONS_ANNULABLES } from "@/lib/territoires/mairie-correction";
import {
  delegationSpecialeAction,
  electionAnnuleeAction,
  remplacerMaireAction,
  retirerEvenementMairieAction,
  type MairieActionResult,
} from "./actions";

const SELECT = "h-11 w-full min-w-0 rounded-md border bg-background px-2 text-sm";
const CHAMP = "min-w-0 flex-1 basis-56 space-y-1.5";

function Retour({ result }: { result: MairieActionResult | null }) {
  if (!result) return null;
  if (!result.ok) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {result.message}
      </p>
    );
  }
  return (
    <p role="status" className="text-sm">
      {result.message}
    </p>
  );
}

function champs(form: HTMLFormElement) {
  const data = new FormData(form);
  return (name: string) => String(data.get(name) ?? "").trim();
}

/** Mayor in office from an act, when the register is behind (#1662). */
export function RemplacerMaireForm({ aujourdhui }: { aujourdhui: string }) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<MairieActionResult | null>(null);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const champ = champs(form);
    const body = {
      communeId: champ("communeId"),
      politicianSlug: champ("politicianSlug"),
      startDate: champ("startDate"),
      sourceUrl: champ("sourceUrl"),
      reason: champ("reason"),
    };
    startTransition(async () => {
      const outcome = await remplacerMaireAction(body);
      setResult(outcome);
      if (outcome.ok) form.reset();
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className={CHAMP}>
          <Label htmlFor="maire-commune">Code INSEE de la commune</Label>
          <Input id="maire-commune" name="communeId" required maxLength={5} className="h-11" />
        </div>
        <div className={CHAMP}>
          <Label htmlFor="maire-fiche">Fiche du maire (slug, comme dans /politiques/…)</Label>
          <Input id="maire-fiche" name="politicianSlug" required maxLength={200} className="h-11" />
        </div>
        <div className={CHAMP}>
          <Label htmlFor="maire-date">Élu par le conseil le</Label>
          <Input
            id="maire-date"
            name="startDate"
            type="date"
            max={aujourdhui}
            required
            className="h-11"
          />
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className={CHAMP}>
          <Label htmlFor="maire-source">Source (procès-verbal, arrêté, page de la mairie)</Label>
          <Input
            id="maire-source"
            name="sourceUrl"
            type="url"
            placeholder="https://"
            maxLength={2000}
            required
            className="h-11"
          />
        </div>
        <div className={CHAMP}>
          <Label htmlFor="maire-motif">Motif</Label>
          <Input
            id="maire-motif"
            name="reason"
            minLength={10}
            maxLength={500}
            placeholder="Élection partielle du 6 décembre 2026, maire élu le 12 décembre"
            required
            className="h-11"
          />
        </div>
      </div>
      <Button type="submit" disabled={pending} className="h-11">
        Enregistrer le maire
      </Button>
      <Retour result={result} />
    </form>
  );
}

/** Annulment of a municipal election by a court, with its source (#1662). */
export function ElectionAnnuleeForm({ aujourdhui }: { aujourdhui: string }) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<MairieActionResult | null>(null);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const champ = champs(form);
    const body = {
      communeId: champ("communeId"),
      electionLabel: champ("electionLabel"),
      juridiction: champ("juridiction"),
      decisionDate: champ("decisionDate"),
      definitive: champ("definitive") === "oui",
      partielle: champ("partielle") || null,
      sourceUrl: champ("sourceUrl"),
      sourceLabel: champ("sourceLabel"),
    };
    startTransition(async () => {
      const outcome = await electionAnnuleeAction(body);
      setResult(outcome);
      if (outcome.ok) form.reset();
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className={CHAMP}>
          <Label htmlFor="annul-commune">Code INSEE de la commune</Label>
          <Input id="annul-commune" name="communeId" required maxLength={5} className="h-11" />
        </div>
        <div className={CHAMP}>
          <Label htmlFor="annul-election">Élection</Label>
          <select id="annul-election" name="electionLabel" required className={SELECT}>
            {ELECTIONS_ANNULABLES.map((label) => (
              <option key={label} value={label}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className={CHAMP}>
          <Label htmlFor="annul-juridiction">Juridiction, sans article</Label>
          <Input
            id="annul-juridiction"
            name="juridiction"
            placeholder="Tribunal administratif de Lille"
            minLength={3}
            maxLength={120}
            required
            className="h-11"
          />
        </div>
        <div className={CHAMP}>
          <Label htmlFor="annul-date">Date de la décision</Label>
          <Input
            id="annul-date"
            name="decisionDate"
            type="date"
            max={aujourdhui}
            required
            className="h-11"
          />
        </div>
        <div className={CHAMP}>
          <Label htmlFor="annul-definitive">Décision définitive</Label>
          <select id="annul-definitive" name="definitive" required className={SELECT}>
            <option value="non">Non (appel possible ou en cours)</option>
            <option value="oui">Oui</option>
          </select>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className={CHAMP}>
          <Label htmlFor="annul-partielle">Élection partielle (si fixée)</Label>
          <Input id="annul-partielle" name="partielle" type="date" className="h-11" />
        </div>
        <div className={CHAMP}>
          <Label htmlFor="annul-url">Source (jugement, communiqué de la préfecture)</Label>
          <Input
            id="annul-url"
            name="sourceUrl"
            type="url"
            placeholder="https://"
            maxLength={2000}
            required
            className="h-11"
          />
        </div>
        <div className={CHAMP}>
          <Label htmlFor="annul-source">Nom de la source</Label>
          <Input
            id="annul-source"
            name="sourceLabel"
            placeholder="Préfecture du Nord"
            minLength={3}
            maxLength={120}
            required
            className="h-11"
          />
        </div>
      </div>
      <Button type="submit" disabled={pending} className="h-11">
        Publier l{"'"}annulation
      </Button>
      <Retour result={result} />
    </form>
  );
}

/** Special delegation appointed by the prefect, from the order (art. L. 2121-35 CGCT). */
export function DelegationSpecialeForm({ aujourdhui }: { aujourdhui: string }) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<MairieActionResult | null>(null);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const champ = champs(form);
    const body = {
      communeId: champ("communeId"),
      startDate: champ("startDate"),
      president: champ("president") || null,
      partielle: champ("partielle") || null,
      sourceUrl: champ("sourceUrl"),
      sourceLabel: champ("sourceLabel"),
    };
    startTransition(async () => {
      const outcome = await delegationSpecialeAction(body);
      setResult(outcome);
      if (outcome.ok) form.reset();
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className={CHAMP}>
          <Label htmlFor="deleg-commune">Code INSEE de la commune</Label>
          <Input id="deleg-commune" name="communeId" required maxLength={5} className="h-11" />
        </div>
        <div className={CHAMP}>
          <Label htmlFor="deleg-date">En fonction depuis le</Label>
          <Input
            id="deleg-date"
            name="startDate"
            type="date"
            max={aujourdhui}
            required
            className="h-11"
          />
        </div>
        <div className={CHAMP}>
          <Label htmlFor="deleg-president">Président de la délégation (facultatif)</Label>
          <Input
            id="deleg-president"
            name="president"
            minLength={3}
            maxLength={120}
            placeholder="Prénom Nom, comme dans l'arrêté"
            className="h-11"
          />
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className={CHAMP}>
          <Label htmlFor="deleg-partielle">Élection partielle (si fixée)</Label>
          <Input id="deleg-partielle" name="partielle" type="date" className="h-11" />
        </div>
        <div className={CHAMP}>
          <Label htmlFor="deleg-url">Source (arrêté ou communiqué de la préfecture)</Label>
          <Input
            id="deleg-url"
            name="sourceUrl"
            type="url"
            placeholder="https://"
            maxLength={2000}
            required
            className="h-11"
          />
        </div>
        <div className={CHAMP}>
          <Label htmlFor="deleg-source">Nom de la source</Label>
          <Input
            id="deleg-source"
            name="sourceLabel"
            placeholder="Préfecture du Rhône"
            minLength={3}
            maxLength={120}
            required
            className="h-11"
          />
        </div>
      </div>
      <Button type="submit" disabled={pending} className="h-11">
        Publier la délégation spéciale
      </Button>
      <Retour result={result} />
    </form>
  );
}

export function RetirerEvenement({ id }: { id: string }) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<MairieActionResult | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        className="h-11"
        onClick={() =>
          startTransition(async () => setResult(await retirerEvenementMairieAction({ id })))
        }
      >
        Retirer
      </Button>
      <Retour result={result} />
    </div>
  );
}
