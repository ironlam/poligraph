"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { OrganizationReviewOutcome as ReviewOutcome } from "@/types/interests";
import { acceptAlias, rejectAlias } from "./actions";

export interface AliasSuggestion {
  publicId: string;
  name: string;
  category: string | null;
}

/**
 * Three decisions for one name found in amendments: tie it to a known organisation, create the
 * organisation (with its SIREN when known), or reject it. Nothing is tied on a name alone: the
 * reviewer chooses.
 */
export function AliasReviewForm({
  aliasId,
  label,
  suggestions,
}: {
  aliasId: string;
  label: string;
  suggestions: AliasSuggestion[];
}) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [publicId, setPublicId] = useState(suggestions[0]?.publicId ?? "");
  // Default official name: the label without its leading article ("la FNSEA" gives "FNSEA").
  const [name, setName] = useState(label.replace(/^(?:les?|la|l['’]|des|du|d['’])\s*/i, ""));
  const suggested = suggestions.find((s) => s.publicId === publicId);
  const [siren, setSiren] = useState("");

  function run(action: () => Promise<ReviewOutcome>) {
    setMessage(null);
    startTransition(async () => {
      const outcome = await action();
      setMessage(outcome.ok ? "Enregistré." : outcome.message);
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">
          Organisation connue (identifiant Poligraph)
          <input
            list={`suggestions-${aliasId}`}
            value={publicId}
            onChange={(e) => setPublicId(e.target.value.trim())}
            placeholder="OR-000123"
            className="min-h-11 rounded-md border px-3"
          />
          <datalist id={`suggestions-${aliasId}`}>
            {suggestions.map((s) => (
              <option key={s.publicId} value={s.publicId}>
                {s.name}
              </option>
            ))}
          </datalist>
        </label>
        <Button
          size="sm"
          className="min-h-11"
          disabled={pending || !publicId}
          onClick={() => run(() => acceptAlias({ aliasId, organizationPublicId: publicId }))}
        >
          Rattacher
        </Button>
        {suggested && (
          <p className="text-sm text-muted-foreground">
            {suggested.name}
            {suggested.category ? ` · ${suggested.category}` : ""}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">
          Nom officiel
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="min-h-11 rounded-md border px-3"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          SIREN (facultatif)
          <input
            value={siren}
            onChange={(e) => setSiren(e.target.value.replace(/\s/g, ""))}
            inputMode="numeric"
            className="min-h-11 w-36 rounded-md border px-3"
          />
        </label>
        <Button
          size="sm"
          variant="outline"
          className="min-h-11"
          disabled={pending || name.trim().length < 2}
          onClick={() =>
            run(() =>
              acceptAlias({ aliasId, newOrganization: { name: name.trim(), siren: siren || null } })
            )
          }
        >
          Créer et rattacher
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="min-h-11"
          disabled={pending}
          onClick={() => run(() => rejectAlias({ aliasId }))}
        >
          Rejeter
        </Button>
      </div>
      {message && (
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      )}
    </div>
  );
}
