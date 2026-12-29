import Link from "next/link";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import {
  AFFAIR_CATEGORY_LABELS,
  AFFAIR_EVENT_TYPE_LABELS,
  AFFAIR_STATUS_LABELS,
  EVENT_OUTCOME_LABELS,
  INVOLVEMENT_LABELS,
  MANDATE_TYPE_LABELS,
} from "@/config/labels";
import { LOCAL_MANDATE_FORM_TYPES } from "@/lib/security/schemas/mandate";
import { EVENT_OUTCOME_VALUES, EVENT_TYPE_VALUES } from "@/lib/security/schemas/affair-event";
import { createAffairFields } from "@/lib/validations/affairs";
import { FICHE_IMPORT_LIMITS } from "@/lib/fiche-import/schema";
import { FICHE_IMPORT_PROMPT, FICHE_IMPORT_TEMPLATE } from "@/lib/fiche-import/template";
import { exportFiche } from "@/services/fiche-import/export";
import { FicheImportForm } from "./FicheImportForm";

export const metadata = {
  title: "Importer une fiche en JSON (admin)",
  robots: { index: false },
};

function Vocabulary({ title, entries }: { title: string; entries: Array<[string, string]> }) {
  return (
    <details className="rounded-md border p-3 text-sm">
      <summary className="cursor-pointer font-medium">
        {title} ({entries.length})
      </summary>
      <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
        {entries.map(([value, label]) => (
          <div key={value} className="flex flex-wrap gap-x-2">
            <dt className="font-mono text-xs">{value}</dt>
            <dd className="text-muted-foreground">{label}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

const labelled = <T extends string>(values: readonly T[], labels: Record<T, string>) =>
  values.map((value): [string, string] => [value, labels[value] ?? value]);

type PageProps = { searchParams: Promise<{ [key: string]: string | string[] | undefined }> };

export default async function FicheImportPage({ searchParams }: PageProps) {
  // `?depuis=<id>`: the profile exported as an import file, to edit and re-import.
  const { depuis } = await searchParams;
  const sourceId = typeof depuis === "string" ? depuis.slice(0, 64) : null;
  const exported = sourceId ? await exportFiche(sourceId) : null;
  const statuses = createAffairFields.shape.status.options;
  const categories = createAffairFields.shape.category.options;
  const involvements = createAffairFields.shape.involvement.unwrap().options;

  return (
    <div className="max-w-4xl space-y-6">
      <Link
        href="/admin/politiques"
        className="text-sm text-muted-foreground hover:text-foreground"
      >
        &larr; Retour à la liste
      </Link>
      <AdminPageHeader
        title="Importer une fiche en JSON"
        description="Une personne, ses mandats locaux, ses affaires avec leurs sources et leur chronologie, en une fois."
        help={`Tout passe, ou rien. Une fiche existante est mise à jour : vérifier montre ce qui sera créé, modifié ou laissé tel quel. Rien n'est publié ni supprimé. Une fiche à la fois : ${FICHE_IMPORT_LIMITS.mandates} mandats, ${FICHE_IMPORT_LIMITS.affairs} affaires et ${FICHE_IMPORT_LIMITS.eventsPerAffair} étapes par affaire au plus.`}
      />
      {sourceId && !exported && (
        <p role="alert" className="text-sm text-destructive">
          Aucune fiche à exporter pour cet identifiant.
        </p>
      )}
      {exported && (
        <section className="rounded-md border bg-muted/40 p-3 text-sm">
          <p>
            Fiche de <strong>{exported.fullName}</strong> chargée ci-dessous. Modifiez le JSON puis
            vérifiez : seules les différences seront écrites. Un champ retiré du JSON garde sa
            valeur.
          </p>
          {exported.notes.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
              {exported.notes.map((note, i) => (
                <li key={i}>{note}</li>
              ))}
            </ul>
          )}
        </section>
      )}
      <FicheImportForm
        key={sourceId ?? "vide"}
        initialText={exported?.text ?? ""}
        template={JSON.stringify(FICHE_IMPORT_TEMPLATE, null, 2)}
        prompt={FICHE_IMPORT_PROMPT}
      />
      <section className="space-y-2" aria-labelledby="vocabulaire">
        <h2 id="vocabulaire" className="text-lg font-semibold">
          Valeurs acceptées
        </h2>
        <Vocabulary
          title="mandates[].type"
          entries={labelled(LOCAL_MANDATE_FORM_TYPES, MANDATE_TYPE_LABELS)}
        />
        <Vocabulary title="affairs[].status" entries={labelled(statuses, AFFAIR_STATUS_LABELS)} />
        <Vocabulary
          title="affairs[].category"
          entries={labelled(categories, AFFAIR_CATEGORY_LABELS)}
        />
        <Vocabulary
          title="affairs[].involvement"
          entries={labelled(involvements, INVOLVEMENT_LABELS)}
        />
        <Vocabulary
          title="affairs[].events[].type"
          entries={labelled(EVENT_TYPE_VALUES, AFFAIR_EVENT_TYPE_LABELS)}
        />
        <Vocabulary
          title="affairs[].events[].outcome"
          entries={labelled(EVENT_OUTCOME_VALUES, EVENT_OUTCOME_LABELS)}
        />
      </section>
    </div>
  );
}
