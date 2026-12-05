"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { reclassifyHistoricalThemeAction } from "../actions";

/**
 * Shown only on a measure that still carries a theme since split into finer ones. The human
 * picks one of the themes that replaced it; subtopics of another theme are removed by the write
 * and kept in the audit log.
 */
export function HistoricalThemeReclassification({
  measureId,
  expectedUpdatedAt,
  historicalLabel,
  targets,
}: {
  measureId: string;
  expectedUpdatedAt: string;
  historicalLabel: string;
  targets: Array<{ theme: string; label: string }>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [failure, setFailure] = useState<string | null>(null);
  const [targetTheme, setTargetTheme] = useState("");
  const [rationale, setRationale] = useState("");

  function submit(): void {
    setFailure(null);
    startTransition(async () => {
      const result = await reclassifyHistoricalThemeAction({
        measureId,
        targetTheme,
        rationale,
        expectedUpdatedAt,
      });
      if (!result.ok) {
        setFailure(result.message);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="mt-3 space-y-3 rounded-lg border border-border p-4">
      <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground">
        « {historicalLabel} » est un ancien thème, remplacé par des thèmes plus précis. Tant que la
        mesure y reste, aucun sous-thème ne peut lui être ajouté. Les sous-thèmes d’un autre thème
        que celui choisi sont retirés et conservés dans le journal d’audit.
      </p>
      {failure && (
        <p
          id={`reclassify-error-${measureId}`}
          role="alert"
          className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
        >
          {failure}
        </p>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1">
          <label htmlFor={`reclassify-theme-${measureId}`} className="text-sm font-bold">
            Nouveau thème
          </label>
          <select
            id={`reclassify-theme-${measureId}`}
            value={targetTheme}
            disabled={pending}
            onChange={(event) => setTargetTheme(event.target.value)}
            className="min-h-11 rounded border border-border bg-background px-3 text-sm"
          >
            <option value="">Choisir un thème</option>
            {targets.map((target) => (
              <option key={target.theme} value={target.theme}>
                {target.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-1 flex-col gap-1">
          <label htmlFor={`reclassify-rationale-${measureId}`} className="text-sm font-bold">
            Justification
          </label>
          <input
            id={`reclassify-rationale-${measureId}`}
            type="text"
            value={rationale}
            maxLength={500}
            disabled={pending}
            aria-describedby={failure ? `reclassify-error-${measureId}` : undefined}
            onChange={(event) => setRationale(event.target.value)}
            className="min-h-11 rounded border border-border bg-background px-3 text-sm"
          />
        </div>
        <Button
          type="button"
          variant="default"
          className="min-h-11"
          disabled={pending || targetTheme === "" || rationale.trim().length < 10}
          onClick={submit}
        >
          {pending ? "Reclassement…" : "Reclasser"}
        </Button>
      </div>
    </div>
  );
}
