"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  FINANCIAL_CONTEXT_LABELS,
  FINANCIAL_CONTEXT_TOPICS,
  FINANCIAL_DECLARATION_LABELS,
} from "@/config/factcheck-financial-context";
import type { FinancialReviewSubject } from "@/lib/data/factcheck-financial-review";

export function FinancialContextReview({
  factCheckId,
  claimText,
  subjects,
}: {
  factCheckId: string;
  claimText: string;
  subjects: FinancialReviewSubject[];
}) {
  const [subjectId, setSubjectId] = useState("");
  const subject = subjects.find((p) => p.id === subjectId);
  return (
    <div className="space-y-5">
      <label className="block font-medium" htmlFor="financial-subject">
        Personne dont les finances sont discutées
      </label>
      <select
        id="financial-subject"
        value={subjectId}
        onChange={(e) => setSubjectId(e.target.value)}
        className="min-h-11 w-full rounded-md border bg-background px-3"
      >
        <option value="">Choisir une personne</option>
        {subjects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.fullName}
          </option>
        ))}
      </select>
      {subjects.length === 0 && (
        <p>
          Aucune personne avec une mention confirmée. Confirmez d’abord la mention dans la liste des
          fact-checks.
        </p>
      )}
      {subject && (
        <SubjectFinancialForm
          key={subject.id}
          factCheckId={factCheckId}
          claimText={claimText}
          subject={subject}
        />
      )}
    </div>
  );
}

function SubjectFinancialForm({
  factCheckId,
  claimText,
  subject,
}: {
  factCheckId: string;
  claimText: string;
  subject: FinancialReviewSubject;
}) {
  const router = useRouter();
  const existing = subject.existing;
  const [documents, setDocuments] = useState(
    existing?.declarationIds.filter((id) =>
      subject.declarations.some((d) => d.id === id && d.selectable)
    ) ?? []
  );
  const [topic, setTopic] = useState(existing?.topic ?? "");
  const [start, setStart] = useState(String(existing?.periodStartYear ?? ""));
  const [end, setEnd] = useState(String(existing?.periodEndYear ?? ""));
  const [rationale, setRationale] = useState(existing?.rationale ?? "");
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [version, setVersion] = useState(existing?.reviewedAt ?? null);
  const selectable = subject.declarations.filter((d) => d.selectable);

  async function save(action: "validate" | "remove") {
    setPending(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/factchecks/${factCheckId}/hatvp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          politicianId: subject.id,
          expectedReviewedAt: version,
          ...(action === "validate"
            ? {
                documents: documents.map((id) => ({
                  id,
                  version: subject.declarations.find((d) => d.id === id)?.version ?? "",
                })),
                topic,
                periodStartYear: Number(start),
                periodEndYear: Number(end),
                rationale,
                confirmed,
                expectedClaimText: claimText,
              }
            : {}),
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        setMessage(
          result.error === "Validation error"
            ? "Vérifiez les documents, le sujet, la période et la justification (20 caractères minimum)."
            : (result.error ?? "Enregistrement impossible.")
        );
        return;
      }
      setConfirmed(false);
      if (action === "remove") {
        setVersion(null);
        setDocuments([]);
      } else setVersion(result.reviewedAt);
      setMessage(
        action === "remove" ? "Références retirées du site public." : "Références validées."
      );
      router.refresh();
    } catch {
      setMessage(
        "Connexion impossible. Rechargez la page pour vérifier l’état avant de réessayer."
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      className="space-y-5"
      aria-describedby={message ? "financial-review-status" : undefined}
      onSubmit={(e) => {
        e.preventDefault();
        void save("validate");
      }}
    >
      {existing?.stale && (
        <p role="status" className="rounded-md border p-3">
          La déclaration ou un document a changé depuis la validation. Le bloc public masque les
          références concernées. Relisez les sources avant de valider à nouveau.
        </p>
      )}
      {!subject.canValidate && (
        <p>
          Cette personne n’a plus de mention confirmée. Vous pouvez retirer les références
          existantes.
        </p>
      )}
      <fieldset disabled={pending || !subject.canValidate} className="space-y-3">
        <legend className="mb-2 font-semibold">Documents retenus (10 maximum)</legend>
        {subject.declarations.map((d) => (
          <div key={d.id} className="rounded-md border p-3">
            <label className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                checked={documents.includes(d.id)}
                disabled={!d.selectable}
                onChange={(e) => {
                  setConfirmed(false);
                  setDocuments(
                    e.target.checked ? [...documents, d.id] : documents.filter((id) => id !== d.id)
                  );
                }}
              />
              <span>
                {FINANCIAL_DECLARATION_LABELS[d.type]}, publication {d.year}
                {!d.selectable ? " (document indisponible ou source non nominative)" : ""}
              </span>
            </label>
            {d.selectable && (
              <a
                href={d.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center text-sm text-primary underline"
              >
                Consulter la fiche HATVP (nouvel onglet)
              </a>
            )}
          </div>
        ))}
        {selectable.length === 0 && (
          <p>Aucun document disponible ne peut être retenu pour cette personne.</p>
        )}
        <label className="block" htmlFor="financial-topic">
          Sujet personnel concerné
        </label>
        <select
          id="financial-topic"
          required
          value={topic}
          onChange={(e) => {
            setTopic(e.target.value);
            setConfirmed(false);
          }}
          className="min-h-11 w-full rounded-md border bg-background px-3"
        >
          <option value="">Choisir le sujet</option>
          {FINANCIAL_CONTEXT_TOPICS.map((t) => (
            <option key={t} value={t}>
              {FINANCIAL_CONTEXT_LABELS[t]}
            </option>
          ))}
        </select>
        <p className="text-sm text-muted-foreground" id="financial-period-help">
          Indiquez les années couvertes par les éléments retenus dans les documents. L’année de
          publication ne suffit pas à établir cette période.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            Première année
            <input
              aria-describedby="financial-period-help"
              type="number"
              min="1900"
              max="2100"
              required
              value={start}
              onChange={(e) => {
                setStart(e.target.value);
                setConfirmed(false);
              }}
              className="mt-1 min-h-11 w-full rounded-md border bg-background px-3"
            />
          </label>
          <label className="block">
            Dernière année
            <input
              aria-describedby="financial-period-help"
              type="number"
              min="1900"
              max="2100"
              required
              value={end}
              onChange={(e) => {
                setEnd(e.target.value);
                setConfirmed(false);
              }}
              className="mt-1 min-h-11 w-full rounded-md border bg-background px-3"
            />
          </label>
        </div>
        <label className="block" htmlFor="financial-rationale">
          Justification de pertinence (interne)
        </label>
        <textarea
          id="financial-rationale"
          required
          minLength={20}
          maxLength={1000}
          value={rationale}
          onChange={(e) => {
            setRationale(e.target.value);
            setConfirmed(false);
          }}
          className="min-h-24 w-full rounded-md border bg-background p-3"
        />
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            required
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          J’ai lu les documents et vérifié la personne, la période et le lien avec la déclaration
          citée.
        </label>
        <button
          type="submit"
          disabled={
            pending ||
            !confirmed ||
            documents.length === 0 ||
            documents.length > 10 ||
            selectable.length === 0
          }
          className="min-h-11 rounded-md bg-primary px-4 font-medium text-primary-foreground disabled:opacity-50"
        >
          {pending ? "Enregistrement…" : "Valider les références"}
        </button>
      </fieldset>
      {version && (
        <button
          type="button"
          disabled={pending}
          onClick={() => void save("remove")}
          className="min-h-11 rounded-md border px-4 disabled:opacity-50"
        >
          Retirer les références de cette personne
        </button>
      )}
      {message && (
        <p id="financial-review-status" role="status" aria-live="polite">
          {message}
        </p>
      )}
    </form>
  );
}
