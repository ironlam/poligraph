"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { validatePartyAtTime } from "@/lib/affairs/party-at-time-validation";
import type {
  AffairFormData,
  PartyOption,
  UpdateAffairField,
} from "@/components/admin/affair-form-data";

interface AffairPartyAtTimeFieldProps {
  formData: AffairFormData;
  updateField: UpdateAffairField;
  parties: PartyOption[];
  /** Value stored in the database when the form opened. */
  savedPartyAtTimeId: string | null;
}

function partyLabel(party: PartyOption): string {
  const name =
    party.shortName && party.shortName !== party.name
      ? `${party.name} (${party.shortName})`
      : party.name;
  const parts = [name];
  if (party.dissolvedDate) parts.push(`dissous en ${party.dissolvedDate.slice(0, 4)}`);
  if (!party.isPublic) parts.push("sans rubrique publique");
  return parts.join(" · ");
}

function formatDay(isoDay: string): string {
  return new Date(`${isoDay}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" });
}

/** Sentence explaining why the facts date falls outside the party's known existence. */
export function partyDateWarning(factsDate: string | undefined, party: PartyOption | undefined) {
  if (!factsDate || !party) return null;
  const check = validatePartyAtTime({
    factsDate: new Date(factsDate),
    partyFoundedDate: party.foundedDate ? new Date(party.foundedDate) : null,
    partyDissolvedDate: party.dissolvedDate ? new Date(party.dissolvedDate) : null,
  });
  if (check.valid) return null;
  return check.reason === "party_founded_after_facts"
    ? `La date des faits (${formatDay(factsDate)}) précède la fondation de ce parti (${formatDay(party.foundedDate!)}).`
    : `La date des faits (${formatDay(factsDate)}) est postérieure à la dissolution de ce parti (${formatDay(party.dissolvedDate!)}).`;
}

export function AffairPartyAtTimeField({
  formData,
  updateField,
  parties,
  savedPartyAtTimeId,
}: AffairPartyAtTimeFieldProps) {
  const selectedId = formData.partyAtTimeId ?? null;
  const selected = parties.find((p) => p.id === selectedId);
  const saved = parties.find((p) => p.id === savedPartyAtTimeId);
  const changed = selectedId !== savedPartyAtTimeId;
  const warning = partyDateWarning(formData.factsDate, selected);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Parti au moment des faits</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <Label htmlFor="partyAtTimeId">Parti au moment des faits (facultatif)</Label>
          <Select
            id="partyAtTimeId"
            aria-describedby={warning ? "partyAtTime-help partyAtTime-warning" : "partyAtTime-help"}
            value={selectedId ?? ""}
            onChange={(e) => updateField("partyAtTimeId", e.target.value || null)}
          >
            <option value="">Aucun rattachement</option>
            {parties.map((party) => (
              <option key={party.id} value={party.id}>
                {partyLabel(party)}
              </option>
            ))}
          </Select>
          <p id="partyAtTime-help" className="mt-1 text-xs text-muted-foreground">
            Valeur enregistrée : {saved ? partyLabel(saved) : "aucun rattachement"}. Ce choix range
            l&apos;affaire dans la rubrique du parti, si le parti en a une ; l&apos;affiliation
            actuelle et l&apos;historique de la personne ne changent pas.
          </p>
          <p
            id="partyAtTime-warning"
            role="status"
            className={
              warning ? "mt-2 rounded-md bg-amber-50 p-3 text-sm text-amber-900" : "sr-only"
            }
          >
            {warning}
          </p>
        </div>

        {changed && (
          <div>
            <Label htmlFor="partyAtTimeJustification">Justification sourcée *</Label>
            <Textarea
              id="partyAtTimeJustification"
              aria-describedby="partyAtTimeJustification-help"
              value={formData.partyAtTimeJustification || ""}
              onChange={(e) => updateField("partyAtTimeJustification", e.target.value)}
              rows={2}
              maxLength={500}
              required
              placeholder="Ex. Le Monde, 12 mars 2019 : élu sous l'étiquette du parti lors des faits."
            />
            <p id="partyAtTimeJustification-help" className="mt-1 text-xs text-muted-foreground">
              Source et date qui établissent l&apos;affiliation à la date des faits. Elle est
              conservée dans le journal d&apos;audit avec l&apos;ancienne et la nouvelle valeur.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
