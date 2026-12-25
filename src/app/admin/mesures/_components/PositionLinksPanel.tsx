"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  confirmPositionLinkAction,
  createPositionLinkAction,
  deletePositionLinkAction,
  type ActionResult,
} from "../actions";
import { FIELD } from "./measure-action-styles";

export type PositionLinkItem = {
  id: string;
  state: "CURRENT" | "REWORDED" | "HIDDEN";
  rationale: string;
  checkedAt: string;
  otherMeasureId: string;
  otherRevisionId: string | null;
  otherText: string | null;
  otherDate: string | null;
};

export type LinkableMeasureItem = {
  id: string;
  revisionId: string;
  text: string;
  /** Date, origin and theme, already worded by the server. */
  meta: string;
};

const STATE_LABELS: Record<PositionLinkItem["state"], string> = {
  CURRENT: "Affiché",
  REWORDED: "À revérifier",
  HIDDEN: "Masqué",
};

const STATE_NOTES: Record<PositionLinkItem["state"], string | null> = {
  CURRENT: null,
  REWORDED: "Masqué du site : le texte d'une des deux mesures a changé depuis la validation.",
  HIDDEN: "Masqué du site : l'autre mesure n'est plus publiée.",
};

export function PositionLinksPanel({
  measureId,
  revisionId,
  candidateName,
  links,
  search,
  results,
  total,
}: {
  measureId: string;
  /** Published revision on screen, null when the measure cannot be linked (not public). */
  revisionId: string | null;
  candidateName: string | null;
  links: PositionLinkItem[];
  search: string;
  results: LinkableMeasureItem[];
  total: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [failure, setFailure] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [rationale, setRationale] = useState("");
  const selected = results.find((item) => item.id === selectedId);

  function run(action: () => Promise<ActionResult>, onSuccess?: () => void): void {
    setFailure(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        setFailure(result.message);
        return;
      }
      onSuccess?.();
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      {failure && (
        <p
          role="alert"
          className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
        >
          {failure}
        </p>
      )}

      {links.length === 0 ? (
        <p className="text-sm text-muted-foreground">Aucune autre position reliée.</p>
      ) : (
        <ul className="space-y-3">
          {links.map((link) => {
            const note = STATE_NOTES[link.state];
            const { otherRevisionId } = link;
            return (
              <li key={link.id} className="space-y-2 rounded-lg border border-border p-4 text-sm">
                <p className="flex flex-wrap items-center gap-2">
                  <span
                    className={
                      link.state === "CURRENT"
                        ? "rounded-full border border-success-border bg-success px-2.5 py-0.5 text-xs font-bold text-success-foreground"
                        : "rounded-full border border-warning-border bg-warning px-2.5 py-0.5 text-xs font-bold text-warning-foreground"
                    }
                  >
                    {STATE_LABELS[link.state]}
                  </span>
                  <span className="text-muted-foreground">Vérifié le {link.checkedAt}</span>
                </p>
                {note && <p className="text-muted-foreground">{note}</p>}
                <Link
                  href={`/admin/mesures/${link.otherMeasureId}`}
                  prefetch={false}
                  className="inline-block text-base font-bold link-inline"
                >
                  {link.otherText ?? "Mesure sans texte publié"}
                </Link>
                {link.otherDate && <p className="text-muted-foreground">{link.otherDate}</p>}
                <p className="text-muted-foreground">Justification : {link.rationale}</p>
                <div className="flex flex-wrap gap-2">
                  {link.state === "REWORDED" && revisionId && otherRevisionId && (
                    <Button
                      type="button"
                      className="min-h-11"
                      disabled={pending}
                      onClick={() =>
                        run(() =>
                          confirmPositionLinkAction({
                            linkId: link.id,
                            measureId,
                            revisionId,
                            otherMeasureId: link.otherMeasureId,
                            otherRevisionId,
                          })
                        )
                      }
                    >
                      Confirmer le lien
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    disabled={pending}
                    onClick={() => {
                      if (
                        !window.confirm("Retirer ce lien ? L'encart disparaît des deux fiches.")
                      ) {
                        return;
                      }
                      run(() => deletePositionLinkAction({ linkId: link.id }));
                    }}
                  >
                    Retirer ce lien
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {revisionId === null ? (
        <p className="text-sm text-muted-foreground">
          Seule une mesure publiée et non retirée peut être reliée à une autre.
        </p>
      ) : (
        <div className="space-y-4 rounded-lg border border-border bg-card p-4">
          <div>
            <h3 className="text-base font-bold">Relier une autre mesure</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Si la candidate ou le candidat a clairement changé d&apos;avis, ne pas relier : créer
              une nouvelle révision de la mesure.
            </p>
          </div>

          {/* A plain GET form: the page reads the search on the server, no admin endpoint needed. */}
          <form method="get" action="#positions-heading">
            <label htmlFor="position-search" className="text-sm font-bold">
              Chercher dans les mesures publiées{candidateName ? ` (${candidateName})` : ""}
            </label>
            <div className="flex items-end gap-2">
              <input
                id="position-search"
                name="relier"
                type="search"
                defaultValue={search}
                className={FIELD}
              />
              <Button type="submit" variant="outline" className="min-h-11">
                Chercher
              </Button>
            </div>
          </form>

          {search !== "" && results.length === 0 && (
            <p className="text-sm text-muted-foreground">Aucune mesure publiée ne correspond.</p>
          )}

          {results.length > 0 && (
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (!selected) return;
                run(
                  () =>
                    createPositionLinkAction({
                      measureId,
                      revisionId,
                      otherMeasureId: selected.id,
                      otherRevisionId: selected.revisionId,
                      rationale,
                    }),
                  () => {
                    setSelectedId("");
                    setRationale("");
                  }
                );
              }}
            >
              <fieldset className="space-y-2">
                <legend className="text-sm font-bold">
                  Mesure à relier
                  {total > results.length && (
                    <span className="ml-2 font-normal text-muted-foreground">
                      {results.length} affichées sur {total}, préciser la recherche
                    </span>
                  )}
                </legend>
                {results.map((item) => (
                  <label
                    key={item.id}
                    className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-border p-3 text-sm has-checked:border-primary"
                  >
                    <input
                      type="radio"
                      name="other-measure"
                      value={item.id}
                      checked={selectedId === item.id}
                      onChange={() => setSelectedId(item.id)}
                      className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
                    />
                    <span>
                      <span className="block text-base">{item.text}</span>
                      <span className="text-muted-foreground">{item.meta}</span>
                    </span>
                  </label>
                ))}
              </fieldset>
              <div>
                <label htmlFor="position-rationale" className="text-sm font-bold">
                  Justification (interne, non publiée)
                </label>
                <textarea
                  id="position-rationale"
                  rows={2}
                  maxLength={1000}
                  value={rationale}
                  onChange={(event) => setRationale(event.target.value)}
                  className={FIELD}
                />
              </div>
              <Button
                type="submit"
                className="min-h-11"
                disabled={pending || !selected || rationale.trim() === ""}
              >
                {pending ? "Enregistrement…" : "Valider et afficher sur les deux fiches"}
              </Button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
