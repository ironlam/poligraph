"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supportsMandateCorrection } from "@/config/mandate-corrections";
import type { DatePrecision } from "@/generated/prisma";

interface Props {
  mandate: {
    id: string;
    politicianId: string;
    type: string;
    title: string;
    institution: string;
    startDate: string;
    endDate: string | null;
    startDatePrecision: DatePrecision;
    endDatePrecision: DatePrecision;
    isCurrent: boolean;
    sourceUrl: string | null;
    officialUrl: string | null;
    source: string | null;
    updatedAt: string;
  };
}

// Keep the stored precision: opening the editor must never invent a month or a day.
function dateInput(iso: string, precision: DatePrecision): string {
  return iso.slice(0, precision === "YEAR" ? 4 : precision === "MONTH" ? 7 : 10);
}

export function MandateCorrectionEditor({ mandate }: Props) {
  const router = useRouter();
  const prefix = useId();
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState<"CORRECT" | "REMOVE">("CORRECT");
  const initial = () => ({
    title: mandate.title,
    institution: mandate.institution,
    startDate: dateInput(mandate.startDate, mandate.startDatePrecision),
    endDate: mandate.endDate ? dateInput(mandate.endDate, mandate.endDatePrecision) : "",
    isCurrent: mandate.isCurrent,
    sourceUrl: mandate.sourceUrl ?? "",
    officialUrl: mandate.officialUrl ?? "",
    reason: "",
  });
  const [fields, setFields] = useState(initial);
  const [version, setVersion] = useState(mandate.updatedAt);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const id = (name: string) => `${prefix}-${name}`;
  const set = (name: keyof typeof fields, value: string | boolean) =>
    setFields((previous) => ({ ...previous, [name]: value }));

  if (!supportsMandateCorrection(mandate.type)) {
    return (
      <p className="text-xs text-muted-foreground">
        Cette fonction se corrige dans son outil dédié (gouvernement ou direction de parti).
      </p>
    );
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || (action === "REMOVE" && !confirmed)) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/mandates/${mandate.id}/correction`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          politicianId: mandate.politicianId,
          expectedUpdatedAt: version,
          reason: fields.reason,
          sourceUrl: fields.sourceUrl,
          ...(action === "CORRECT"
            ? {
                title: fields.title,
                institution: fields.institution,
                startDate: fields.startDate,
                endDate: fields.isCurrent ? null : fields.endDate || null,
                isCurrent: fields.isCurrent,
                officialUrl: fields.officialUrl || null,
              }
            : {}),
        }),
      });
      if (!response.ok) {
        const body = await response.json();
        throw new Error(
          body.issues?.map((issue: { message: string }) => issue.message).join(" · ") ||
            body.error ||
            "Enregistrement impossible."
        );
      }
      setSaved(true);
      setOpen(false);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Enregistrement impossible.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {!open && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setFields(initial());
            setVersion(mandate.updatedAt);
            setAction("CORRECT");
            setConfirmed(false);
            setError("");
            setSaved(false);
            setOpen(true);
          }}
        >
          Corriger ou retirer ce mandat
        </Button>
      )}
      {saved && (
        <p role="status" className="text-sm">
          Modification enregistrée. Actualisation de la fiche publique demandée.
        </p>
      )}
      {open && (
        <form onSubmit={submit} className="space-y-3 rounded-lg border p-3">
          <p className="text-sm font-medium">{mandate.title}</p>
          <Label htmlFor={id("action")}>Action</Label>
          <select
            id={id("action")}
            value={action}
            onChange={(e) => {
              setAction(e.target.value as typeof action);
              setConfirmed(false);
            }}
            className="w-full rounded-md border bg-background p-2 text-sm"
            disabled={busy}
          >
            <option value="CORRECT">Corriger le mandat</option>
            <option value="REMOVE">Retirer une entrée erronée</option>
          </select>
          {action === "CORRECT" && (
            <>
              <div>
                <Label htmlFor={id("title")}>Intitulé *</Label>
                <Input
                  id={id("title")}
                  value={fields.title}
                  onChange={(e) => set("title", e.target.value)}
                  required
                  maxLength={500}
                  disabled={busy}
                />
              </div>
              <div>
                <Label htmlFor={id("institution")}>Institution *</Label>
                <Input
                  id={id("institution")}
                  value={fields.institution}
                  onChange={(e) => set("institution", e.target.value)}
                  required
                  maxLength={200}
                  disabled={busy}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Dates : AAAA, AAAA-MM ou AAAA-MM-JJ, selon la précision de la source.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor={id("start")}>Début *</Label>
                  <Input
                    id={id("start")}
                    value={fields.startDate}
                    onChange={(e) => set("startDate", e.target.value)}
                    required
                    disabled={busy}
                  />
                </div>
                <div>
                  <Label htmlFor={id("end")}>Fin</Label>
                  <Input
                    id={id("end")}
                    value={fields.endDate}
                    onChange={(e) => set("endDate", e.target.value)}
                    disabled={busy || fields.isCurrent}
                    placeholder="Inconnue si vide"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={fields.isCurrent}
                  onChange={(e) => set("isCurrent", e.target.checked)}
                  disabled={busy}
                />
                Mandat en cours
              </label>
              <p className="text-xs text-muted-foreground">
                Un mandat terminé peut avoir une date de fin inconnue.
              </p>
              <div>
                <Label htmlFor={id("official")}>URL officielle</Label>
                <Input
                  id={id("official")}
                  type="url"
                  value={fields.officialUrl}
                  onChange={(e) => set("officialUrl", e.target.value)}
                  disabled={busy}
                />
              </div>
            </>
          )}
          <div>
            <Label htmlFor={id("source")}>Source justifiant la correction *</Label>
            <Input
              id={id("source")}
              type="url"
              value={fields.sourceUrl}
              onChange={(e) => set("sourceUrl", e.target.value)}
              required
              disabled={busy}
              placeholder="https://…"
            />
          </div>
          <div>
            <Label htmlFor={id("reason")}>Motif de la correction *</Label>
            <Textarea
              id={id("reason")}
              value={fields.reason}
              onChange={(e) => set("reason", e.target.value)}
              minLength={10}
              maxLength={500}
              required
              disabled={busy}
            />
          </div>
          {mandate.source && mandate.source !== "MANUAL" && (
            <p className="text-xs text-muted-foreground">
              Entrée importée : une prochaine synchronisation peut rétablir les données de la
              source. Vérifiez aussi l’import concerné.
            </p>
          )}
          {action === "REMOVE" && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                disabled={busy}
              />
              Je confirme que cette entrée est erronée. Elle sera supprimée, avec ses données
              conservées dans le journal d’audit.
            </label>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              variant={action === "REMOVE" ? "destructive" : "default"}
              disabled={busy || (action === "REMOVE" && !confirmed)}
            >
              {busy
                ? "Enregistrement…"
                : action === "REMOVE"
                  ? "Retirer le mandat erroné"
                  : "Enregistrer la correction"}
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>
              Annuler
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
