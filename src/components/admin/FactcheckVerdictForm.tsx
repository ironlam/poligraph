"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FACTCHECK_RATING_LABELS } from "@/config/labels";
import { mapTextualRating } from "@/lib/factchecks/verdict-rating";
import type { FactCheckRating } from "@/generated/prisma";

const RATING_OPTIONS: FactCheckRating[] = [
  "TRUE",
  "MOSTLY_TRUE",
  "HALF_TRUE",
  "MISLEADING",
  "OUT_OF_CONTEXT",
  "MOSTLY_FALSE",
  "FALSE",
  "UNVERIFIABLE",
];

/** Wordings newsrooms commonly use, offered as suggestions: the field stays free text. */
const VERDICT_SUGGESTIONS = [
  "Faux",
  "Plutôt faux",
  "Trompeur",
  "Hors contexte",
  "À nuancer",
  "Plutôt vrai",
  "Vrai",
  "Invérifiable",
];

const fieldClass = "w-full rounded-md border bg-background px-3 py-2 text-sm";

/**
 * One row of the verdict queue. The admin reads the article and copies the verified statement
 * and the newsroom's verdict. The rating is proposed from the verdict typed, with the same
 * normalization as the API sync, and stays the admin's choice: no default is ever submitted.
 */
export function FactcheckVerdictForm({
  factcheckId,
  canPublish,
}: {
  factcheckId: string;
  /** False when the newsroom is off the allow-list: the draft can be completed, not published. */
  canPublish: boolean;
}) {
  const id = useId();
  const [claimText, setClaimText] = useState("");
  const [claimant, setClaimant] = useState("");
  const [verdict, setVerdict] = useState("");
  const [rating, setRating] = useState<FactCheckRating | "">("");
  const [ratingChosen, setRatingChosen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function onVerdictChange(value: string) {
    setVerdict(value);
    if (ratingChosen) return;
    // The normalization falls back on UNVERIFIABLE for a wording it does not know: that
    // fallback is not a proposal, so the select is left empty for the admin to choose.
    const proposed = mapTextualRating(value);
    if (proposed === "UNVERIFIABLE") {
      setRating("");
      return;
    }
    setRating(proposed);
  }

  function submit(publish: boolean) {
    setError(null);
    if (rating === "") {
      setError("Choisissez le verdict normalisé.");
      return;
    }
    startTransition(async () => {
      const res = await fetch(`/api/admin/factchecks/${factcheckId}/verdict`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          claimText,
          claimant: claimant.trim() || null,
          verdict,
          verdictRating: rating,
          publish,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error ?? "L'enregistrement a échoué. Vérifiez les champs.");
        return;
      }
      router.refresh();
    });
  }

  return (
    <form
      className="grid gap-3 md:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit(false);
      }}
    >
      <div className="md:col-span-2">
        <label htmlFor={`${id}-claim`} className="mb-1 block text-xs font-medium">
          Déclaration vérifiée, telle que l{"'"}article la rapporte
        </label>
        <textarea
          id={`${id}-claim`}
          required
          minLength={10}
          maxLength={1000}
          rows={2}
          value={claimText}
          disabled={isPending}
          onChange={(e) => setClaimText(e.target.value)}
          className={fieldClass}
        />
      </div>
      <div>
        <label htmlFor={`${id}-claimant`} className="mb-1 block text-xs font-medium">
          Auteur de la déclaration (facultatif)
        </label>
        <input
          id={`${id}-claimant`}
          type="text"
          maxLength={200}
          value={claimant}
          disabled={isPending}
          onChange={(e) => setClaimant(e.target.value)}
          className={`${fieldClass} min-h-11`}
        />
      </div>
      <div>
        <label htmlFor={`${id}-verdict`} className="mb-1 block text-xs font-medium">
          Verdict, dans les mots de la rédaction
        </label>
        <input
          id={`${id}-verdict`}
          type="text"
          required
          minLength={2}
          maxLength={120}
          list={`${id}-verdicts`}
          value={verdict}
          disabled={isPending}
          onChange={(e) => onVerdictChange(e.target.value)}
          className={`${fieldClass} min-h-11`}
        />
        <datalist id={`${id}-verdicts`}>
          {VERDICT_SUGGESTIONS.map((label) => (
            <option key={label} value={label} />
          ))}
        </datalist>
      </div>
      <div>
        <label htmlFor={`${id}-rating`} className="mb-1 block text-xs font-medium">
          Verdict normalisé
        </label>
        <select
          id={`${id}-rating`}
          required
          value={rating}
          disabled={isPending}
          onChange={(e) => {
            setRating(e.target.value as FactCheckRating | "");
            setRatingChosen(true);
          }}
          className={`${fieldClass} min-h-11`}
        >
          <option value="">À choisir</option>
          {RATING_OPTIONS.map((r) => (
            <option key={r} value={r}>
              {FACTCHECK_RATING_LABELS[r]}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <button
          type="submit"
          disabled={isPending}
          className="min-h-11 rounded-md border px-4 text-sm font-medium hover:bg-muted disabled:opacity-50"
        >
          Enregistrer en brouillon
        </button>
        {canPublish && (
          <button
            type="button"
            disabled={isPending}
            onClick={(e) => {
              if (e.currentTarget.form?.reportValidity()) submit(true);
            }}
            className="min-h-11 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            Enregistrer et publier
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive md:col-span-2">
          {error}
        </p>
      )}
    </form>
  );
}
