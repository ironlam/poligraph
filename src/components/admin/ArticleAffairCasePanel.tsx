"use client";

import type { PublicationStatus } from "@/generated/prisma";
import { PUBLICATION_STATUS_LABELS } from "@/config/labels";
import { useState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface CasePanelAffair {
  id: string;
  title: string;
  publicationStatus: string;
  politician: { fullName: string };
  case: { id: string; title: string } | null;
}

/**
 * Dossier commun (#1479, lot 2), from the press workbench: an article that names
 * several people often reports one procedure. The moderator ticks the fiches that
 * belong to it; nothing is ticked by default, since an article can also cover two
 * unrelated cases.
 */
export function ArticleAffairCasePanel({
  affairs,
  onDone,
}: {
  affairs: CasePanelAffair[];
  onDone: () => Promise<void> | void;
}) {
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const selected = affairs.filter((a) => checked[a.id]);
  const cases = [
    ...new Map(selected.flatMap((a) => (a.case ? [[a.case.id, a.case]] : []))).values(),
  ];
  const needsTitle = cases.length === 0;
  const blocked = cases.length > 1;

  async function submit() {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/admin/affaires/dossiers/regrouper", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          affairIds: selected.map((a) => a.id),
          ...(needsTitle ? { title } : {}),
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(payload.error ?? `Échec (${res.status})`);
      setSuccess("Les fiches sont rattachées au même dossier.");
      setChecked({});
      setTitle("");
      await onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur inconnue");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>Même dossier</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          Cochez les fiches qui relèvent de la même procédure (même instruction, même procès). Un
          article qui cite deux affaires sans lien ne justifie pas un dossier. Le rattachement ne
          modifie aucune fiche ; les fiches publiées se citent ensuite dans « Dans le même dossier
          ».
        </p>
        <fieldset className="space-y-2">
          <legend className="sr-only">Fiches liées à cet article</legend>
          {affairs.map((a) => (
            <label key={a.id} className="flex min-h-11 items-start gap-3 rounded-md border p-3">
              <input
                type="checkbox"
                className="mt-1 h-5 w-5"
                checked={Boolean(checked[a.id])}
                onChange={(e) => setChecked((prev) => ({ ...prev, [a.id]: e.target.checked }))}
              />
              <span>
                <span className="font-medium">{a.politician.fullName}</span> · {a.title} ·{" "}
                {PUBLICATION_STATUS_LABELS[a.publicationStatus as PublicationStatus] ??
                  a.publicationStatus}
                <span className="block text-xs text-muted-foreground">
                  {a.case ? (
                    <>
                      Dossier :{" "}
                      <Link
                        href={`/admin/affaires/dossiers/${a.case.id}`}
                        prefetch={false}
                        className="underline-offset-4 hover:underline"
                      >
                        {a.case.title}
                      </Link>
                    </>
                  ) : (
                    "Aucun dossier"
                  )}
                </span>
              </span>
            </label>
          ))}
        </fieldset>

        {selected.length >= 2 && needsTitle && (
          <div className="space-y-1">
            <Label htmlFor="article-case-title">Titre du nouveau dossier</Label>
            <Input
              id="article-case-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="min-h-11"
              maxLength={200}
            />
          </div>
        )}
        {selected.length >= 2 && cases.length === 1 && (
          <p>Les fiches cochées rejoindront le dossier « {cases[0]!.title} ».</p>
        )}
        {blocked && (
          <p role="alert" className="text-destructive">
            Les fiches cochées appartiennent à des dossiers différents. Regroupez-les depuis l’écran
            d’un dossier.
          </p>
        )}

        <Button
          type="button"
          className="min-h-11"
          disabled={
            busy || selected.length < 2 || blocked || (needsTitle && title.trim().length < 3)
          }
          onClick={() => void submit()}
        >
          {busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" aria-hidden="true" />}
          Rattacher au même dossier
        </Button>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        {success && (
          <p role="status" className="text-emerald-700 dark:text-emerald-400">
            {success}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
