"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { AffairPicker } from "@/components/admin/AffairPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

// Dossier commun (#1479, lot 2). Every action goes through /api/admin/affaires/dossiers,
// which writes the audit log. Nothing here is public before lot 3.

async function send(url: string, method: "POST" | "PATCH", body: unknown) {
  const res = await fetch(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await res.json().catch(() => ({}))) as { error?: string; id?: string };
  if (!res.ok) throw new Error(payload.error ?? `Échec (${res.status})`);
  return payload;
}

function ErrorLine({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  );
}

/** Creates an empty case, then opens it. */
export function AffairCaseCreateForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await send("/api/admin/affaires/dossiers", "POST", { title });
      router.push(`/admin/affaires/dossiers/${created.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur inconnue");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <Label htmlFor="affair-case-new-title">Titre du nouveau dossier</Label>
      <div className="flex flex-wrap gap-2">
        <Input
          id="affair-case-new-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Financement libyen de la campagne présidentielle de 2007"
          className="min-h-11 flex-1"
          maxLength={200}
        />
        <Button type="submit" className="min-h-11" disabled={busy || title.trim().length < 3}>
          {busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" />}
          Créer
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Un titre neutre et factuel, sans verdict : il nomme la procédure, pas sa conclusion.
      </p>
      <ErrorLine error={error} />
    </form>
  );
}

/** Title and summary. The slug does not change with the title. */
export function AffairCaseDetailsForm({
  caseId,
  title: initialTitle,
  summary: initialSummary,
}: {
  caseId: string;
  title: string;
  summary: string | null;
}) {
  const router = useRouter();
  const [title, setTitle] = useState(initialTitle);
  const [summary, setSummary] = useState(initialSummary ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await send(`/api/admin/affaires/dossiers/${caseId}`, "PATCH", {
        title,
        summary: summary.trim() ? summary : null,
      });
      setSaved(true);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur inconnue");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor="affair-case-title">Titre</Label>
        <Input
          id="affair-case-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="min-h-11"
          maxLength={200}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="affair-case-summary">Résumé (facultatif)</Label>
        <Textarea
          id="affair-case-summary"
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          rows={4}
          maxLength={5000}
        />
        <p className="text-xs text-muted-foreground">
          Il décrit la procédure, jamais la situation d’une personne : elle reste sur sa fiche.
        </p>
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" className="min-h-11" disabled={busy || title.trim().length < 3}>
          {busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" />}
          Enregistrer
        </Button>
        {saved && (
          <span role="status" className="text-sm text-muted-foreground">
            Enregistré.
          </span>
        )}
      </div>
      <ErrorLine error={error} />
    </form>
  );
}

/** Adds a fiche to the case. A fiche already in another case is refused by the API. */
export function AffairCaseAddAffair({ caseId }: { caseId: string }) {
  const router = useRouter();
  const [affairId, setAffairId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add() {
    if (!affairId) return;
    setBusy(true);
    setError(null);
    try {
      await send(`/api/admin/affaires/dossiers/${caseId}/affaires`, "POST", {
        operation: "ADD",
        affairId,
      });
      setAffairId(null);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur inconnue");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <AffairPicker
        value={affairId}
        onChange={(id) => setAffairId(id)}
        label="Ajouter une fiche"
        description="Une fiche par personne, de la même procédure. Une simple mention n’y a pas sa place."
      />
      <Button type="button" className="min-h-11" disabled={busy || !affairId} onClick={add}>
        {busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" />}
        Ajouter au dossier
      </Button>
      <ErrorLine error={error} />
    </div>
  );
}

export function AffairCaseRemoveAffair({
  caseId,
  affairId,
  label,
}: {
  caseId: string;
  affairId: string;
  label: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (!window.confirm(`Retirer « ${label} » de ce dossier ? La fiche n’est pas modifiée.`))
      return;
    setBusy(true);
    setError(null);
    try {
      await send(`/api/admin/affaires/dossiers/${caseId}/affaires`, "POST", {
        operation: "REMOVE",
        affairId,
      });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur inconnue");
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-11"
        disabled={busy}
        onClick={remove}
        aria-label={`Retirer ${label} du dossier`}
        title={`Retirer ${label} du dossier`}
      >
        Retirer
      </Button>
      <ErrorLine error={error} />
    </div>
  );
}

/**
 * From a fiche: join an existing case, or create one around it. Cases are few, so a
 * plain list is enough.
 */
export function AffairCaseAttach({
  affairId,
  cases,
}: {
  affairId: string;
  cases: Array<{ id: string; title: string }>;
}) {
  const router = useRouter();
  const [caseId, setCaseId] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function attach() {
    setBusy(true);
    setError(null);
    try {
      if (caseId) {
        await send(`/api/admin/affaires/dossiers/${caseId}/affaires`, "POST", {
          operation: "ADD",
          affairId,
        });
      } else {
        await send("/api/admin/affaires/dossiers", "POST", { title, affairIds: [affairId] });
      }
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur inconnue");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor={`attach-case-${affairId}`}>Dossier existant</Label>
        <select
          id={`attach-case-${affairId}`}
          value={caseId}
          onChange={(e) => setCaseId(e.target.value)}
          className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
        >
          <option value="">Nouveau dossier…</option>
          {cases.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
      </div>
      {!caseId && (
        <div className="space-y-1">
          <Label htmlFor={`attach-case-title-${affairId}`}>Titre du nouveau dossier</Label>
          <Input
            id={`attach-case-title-${affairId}`}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="min-h-11"
            maxLength={200}
          />
        </div>
      )}
      <Button
        type="button"
        className="min-h-11"
        disabled={busy || (!caseId && title.trim().length < 3)}
        onClick={attach}
      >
        {busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" />}
        {caseId ? "Rattacher au dossier" : "Créer le dossier avec cette fiche"}
      </Button>
      <ErrorLine error={error} />
    </div>
  );
}
