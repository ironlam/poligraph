"use client";

import { useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { safeJsonParse } from "@/lib/api/safe-json";
import type {
  FicheImportActionResult,
  FicheImportChange,
  FicheImportHomonym,
  FicheImportReport,
} from "@/types/fiche-import";
import { ficheImportAction } from "./actions";

type Props = { template: string; prompt: string; initialText?: string };

function MessageList({
  title,
  items,
  tone,
}: {
  title: string;
  items: string[];
  tone: "error" | "warning" | "info";
}) {
  if (items.length === 0) return null;
  const styles = {
    error: "border-destructive/40 bg-destructive/5 text-destructive",
    warning: "border-warning-border bg-warning/10 text-warning-foreground",
    info: "border-border bg-muted/40 text-foreground",
  }[tone];
  return (
    <section className={`rounded-md border p-3 text-sm ${styles}`}>
      <h3 className="mb-1 font-semibold">
        {title} ({items.length})
      </h3>
      <ul className="list-disc space-y-1 pl-5">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </section>
  );
}

function HomonymCard({
  homonym,
  acknowledged,
  onAcknowledge,
  onAttach,
}: {
  homonym: FicheImportHomonym;
  acknowledged: boolean;
  onAcknowledge: (checked: boolean) => void;
  onAttach: () => void;
}) {
  const id = `homonym-${homonym.id}`;
  return (
    <li className="rounded-md border p-3 text-sm">
      <p className="font-medium">
        <Link
          href={`/admin/politiques/${homonym.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          {homonym.fullName}
        </Link>{" "}
        <span className="text-muted-foreground">
          {homonym.publicId ?? "sans poligraphId"} · {homonym.publicationStatus}
        </span>
      </p>
      <p className="text-muted-foreground">
        {[homonym.birthDate && `né(e) le ${homonym.birthDate}`, homonym.birthPlace, homonym.party]
          .filter(Boolean)
          .join(" · ") || "Ni date ni lieu de naissance en base"}
      </p>
      {homonym.mandates.length > 0 && (
        <p className="text-muted-foreground">{homonym.mandates.join(" ; ")}</p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <label htmlFor={id} className="inline-flex min-h-11 items-center gap-2">
          <input
            id={id}
            type="checkbox"
            checked={acknowledged}
            onChange={(e) => onAcknowledge(e.target.checked)}
            className="h-4 w-4"
          />
          C{"'"}est une autre personne
        </label>
        <Button type="button" variant="outline" className="min-h-11" onClick={onAttach}>
          C{"'"}est elle : rattacher l{"'"}import à cette fiche
        </Button>
      </div>
    </li>
  );
}

const ACTION_LABELS: Record<FicheImportChange["action"], string> = {
  create: "Nouveau",
  update: "Modifié",
  unchanged: "Inchangé",
  manual: "À reporter",
};

const ACTION_STYLES: Record<FicheImportChange["action"], string> = {
  create: "bg-success/15 text-success-foreground",
  update: "bg-warning/15 text-warning-foreground",
  unchanged: "bg-muted text-muted-foreground",
  manual: "bg-destructive/10 text-destructive",
};

function ChangeItem({ change }: { change: FicheImportChange }) {
  return (
    <li className="rounded-md border p-2">
      <div className="flex flex-wrap items-baseline gap-2">
        <span
          className={`rounded px-1.5 py-0.5 text-xs font-medium ${ACTION_STYLES[change.action]}`}
        >
          {ACTION_LABELS[change.action]}
        </span>
        <span className="text-xs text-muted-foreground">{change.scope}</span>
        <span className="min-w-0 break-words">{change.label}</span>
      </div>
      {change.note && (
        <p className="mt-1 text-xs text-muted-foreground">
          {change.href ? (
            <Link href={change.href} className="underline">
              {change.note}
            </Link>
          ) : (
            change.note
          )}
        </p>
      )}
      {change.fields.length > 0 && (
        <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
          {change.fields.map((f) => (
            <div key={f.field} className="contents">
              <dt className="font-mono text-muted-foreground">{f.field}</dt>
              <dd className="min-w-0 break-words">
                <del className="text-muted-foreground">{f.before}</del>{" "}
                <span aria-hidden="true">→</span>
                <span className="sr-only">devient</span>{" "}
                <ins className="no-underline">{f.after}</ins>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </li>
  );
}

/** The differential: what the import writes, changes, leaves alone or leaves to the editor. */
function Summary({ report }: { report: FicheImportReport }) {
  const { target, changes } = report;
  if (!target) return null;
  const who =
    target.kind === "new"
      ? `Nouvelle fiche en brouillon : ${target.fullName}`
      : `Fiche existante : ${target.fullName} (${target.publicId ?? target.id}, ${target.publicationStatus})`;
  const count = (action: FicheImportChange["action"]) =>
    changes.filter((c) => c.action === action).length;
  const visible = changes.filter((c) => c.action !== "unchanged");
  const unchanged = changes.filter((c) => c.action === "unchanged");
  return (
    <section className="space-y-2 rounded-md border p-3 text-sm">
      <h3 className="font-semibold">Ce que l{"'"}import va faire</h3>
      <p>{who}</p>
      <p className="text-muted-foreground">
        {count("create")} à créer, {count("update")} à modifier, {unchanged.length} inchangé(s)
        {count("manual") > 0 && `, ${count("manual")} à reporter à la main`}.
      </p>
      {visible.length > 0 && (
        <ul className="space-y-1.5">
          {visible.map((c, i) => (
            <ChangeItem key={i} change={c} />
          ))}
        </ul>
      )}
      {unchanged.length > 0 && (
        <details>
          <summary className="cursor-pointer text-muted-foreground">
            Voir les {unchanged.length} élément(s) inchangé(s)
          </summary>
          <ul className="mt-1.5 space-y-1.5">
            {unchanged.map((c, i) => (
              <ChangeItem key={i} change={c} />
            ))}
          </ul>
        </details>
      )}
      <p className="text-muted-foreground">
        Rien n{"'"}est publié ni supprimé. Une affaire ou une étape publiée ne change pas ici : ses
        différences sont listées, avec le lien pour les reporter.
      </p>
    </section>
  );
}

export function FicheImportForm({ template, prompt, initialText = "" }: Props) {
  const [text, setText] = useState(initialText);
  const [result, setResult] = useState<FicheImportActionResult | null>(null);
  const [acknowledged, setAcknowledged] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState<"check" | "import" | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  // Only the latest request may change the screen.
  const requestId = useRef(0);

  const report = result?.report ?? null;
  const homonyms = report?.target?.kind === "new" ? report.target.homonyms : [];
  const unresolved = homonyms.filter((h) => !acknowledged.has(h.id));
  const canImport =
    result?.kind === "report" &&
    report !== null &&
    report.target !== null &&
    report.errors.length === 0 &&
    unresolved.length === 0 &&
    pending === null;

  async function run(mode: "check" | "import", input = text) {
    const id = ++requestId.current;
    setPending(mode);
    setFailure(null);
    try {
      const next = await ficheImportAction({
        mode,
        text: input,
        acknowledgedHomonymIds: [...acknowledged],
      });
      if (id !== requestId.current) return;
      setResult(next);
    } catch {
      if (id !== requestId.current) return;
      setFailure("Le serveur n'a pas répondu. Rien n'a été écrit, réessayez.");
    } finally {
      if (id === requestId.current) setPending(null);
    }
  }

  function onTextChange(value: string) {
    if (pending !== null) return;
    setText(value);
    // A checked report no longer describes the text: it must be checked again.
    if (result?.kind === "report") setResult(null);
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    onTextChange(await file.text());
    event.target.value = "";
  }

  function attachTo(homonym: FicheImportHomonym) {
    const parsed = safeJsonParse<Record<string, unknown>>(text);
    if (!parsed.success || typeof parsed.data !== "object" || parsed.data === null) return;
    // The whole identity goes, its party with it: an existing profile keeps its own history.
    const next = JSON.stringify(
      { ...parsed.data, politician: { existing: homonym.publicId ?? homonym.slug } },
      null,
      2
    );
    setText(next);
    setAcknowledged(new Set());
    void run("check", next);
  }

  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
    } catch {
      setCopied(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={() => copy("modèle", template)}
        >
          Copier le modèle JSON
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={() => copy("consigne", prompt)}
        >
          Copier la consigne pour un assistant
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="min-h-11"
          disabled={pending !== null}
          onClick={() => onTextChange(template)}
        >
          Partir du modèle
        </Button>
        <span role="status" className="self-center text-sm text-muted-foreground">
          {copied && `${copied[0]!.toUpperCase()}${copied.slice(1)} copié(e).`}
        </span>
      </div>

      <div className="space-y-2">
        <Label htmlFor="fiche-json">JSON de la fiche</Label>
        <Textarea
          id="fiche-json"
          value={text}
          onChange={(e) => onTextChange(e.target.value)}
          spellCheck={false}
          // Frozen while a request runs: its answer must describe the text on screen.
          readOnly={pending !== null}
          rows={18}
          className="font-mono text-xs"
          placeholder='{ "format": "poligraph-fiche/1", "politician": { ... }, "mandates": [ ... ], "affairs": [ ... ] }'
          aria-describedby="fiche-json-help"
        />
        <p id="fiche-json-help" className="text-xs text-muted-foreground">
          Collez le JSON ou chargez un fichier .json. Vérifier ne touche à rien.
        </p>
        <input
          type="file"
          accept="application/json,.json"
          onChange={onFile}
          disabled={pending !== null}
          aria-label="Charger un fichier JSON"
          className="text-sm"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className="min-h-11"
          disabled={!text.trim() || pending !== null}
          onClick={() => run("check")}
        >
          {pending === "check" ? "Vérification…" : "Vérifier"}
        </Button>
        <Button
          type="button"
          variant="secondary"
          className="min-h-11"
          disabled={!canImport}
          onClick={() => run("import")}
        >
          {pending === "import" ? "Import en cours…" : "Importer"}
        </Button>
      </div>

      {failure && (
        <p role="alert" className="text-sm text-destructive">
          {failure}
        </p>
      )}

      <div aria-live="polite" className="space-y-3">
        {result?.kind === "imported" && (
          <section className="rounded-md border border-success-border bg-success/10 p-3 text-sm text-success-foreground">
            <h3 className="mb-1 font-semibold">Import terminé</h3>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <Link
                  href={`/admin/politiques/${result.created.politician.id}`}
                  className="underline"
                >
                  {result.created.politician.fullName}
                </Link>{" "}
                ({result.created.politician.created ? "fiche créée" : "fiche existante"},{" "}
                {result.created.applied.created} élément(s) créé(s),{" "}
                {result.created.applied.updated} modifié(s))
              </li>
              {result.created.affairs.map((affair) => (
                <li key={affair.id}>
                  <Link href={`/admin/affaires/${affair.id}`} className="underline">
                    {affair.title}
                  </Link>{" "}
                  ({affair.created ? "créée" : "mise à jour"})
                </li>
              ))}
            </ul>
            <p className="mt-2">
              Prochaine étape : relire chaque affaire, valider le rapprochement, puis publier.
            </p>
          </section>
        )}
        {result?.kind === "imported" && (
          <MessageList
            title="À vérifier avant publication"
            items={result.created.warnings}
            tone="warning"
          />
        )}
        {report && <MessageList title="Erreurs à corriger" items={report.errors} tone="error" />}
        {report && (
          <MessageList title="Corrections appliquées" items={report.notices} tone="info" />
        )}
        {report && (
          <MessageList title="Points d'attention" items={report.warnings} tone="warning" />
        )}
        {result?.kind === "report" && report && report.errors.length === 0 && (
          <Summary report={report} />
        )}
        {result?.kind === "report" && homonyms.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">
              {homonyms.length} fiche(s) du même nom : à trancher avant d{"'"}importer
            </h3>
            <ul className="space-y-2">
              {homonyms.map((homonym) => (
                <HomonymCard
                  key={homonym.id}
                  homonym={homonym}
                  acknowledged={acknowledged.has(homonym.id)}
                  onAcknowledge={(checked) =>
                    setAcknowledged((prev) => {
                      const next = new Set(prev);
                      if (checked) next.add(homonym.id);
                      else next.delete(homonym.id);
                      return next;
                    })
                  }
                  onAttach={() => attachTo(homonym)}
                />
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
