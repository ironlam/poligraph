import { ExternalLink, Image as ImageIcon, Info, Video } from "lucide-react";
import { ReportLink } from "@/components/feedback/ReportLink";
import { SocialIcon } from "@/components/layout/SocialIcon";
import { PoliticianAvatar } from "@/components/politicians/PoliticianAvatar";
import {
  getPublicationsCandidat,
  type Publication,
  type PublicationsCandidat,
} from "@/lib/data/candidate-publications";

/** Who the posts are shown under: the name and portrait of the fiche, never those of the network. */
export interface AuteurPublications {
  nom: string;
  photoUrl: string | null;
  blobPhotoUrl: string | null;
}

const DATE = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Europe/Paris",
});

const LIEN = "inline-flex min-h-11 items-center gap-1.5 text-primary underline underline-offset-4";
/** Bluesky's own blue, on the logo only: 3.5:1 on the card in light mode, more in dark. */
const BLEU_BLUESKY = "text-[#1185fe]";

const MEDIA = {
  IMAGE: { Icone: ImageIcon, texte: "Avec une image" },
  VIDEO: { Icone: Video, texte: "Avec une vidéo" },
};

/** One post, laid out as the network shows it: portrait, name and handle, text, date. */
function Carte({
  publication,
  auteur,
  handle,
}: {
  publication: Publication;
  auteur: AuteurPublications;
  handle: string;
}) {
  const media = publication.media && MEDIA[publication.media];
  return (
    <li className="flex min-w-0 flex-col rounded-2xl border border-border bg-card px-3.5 pt-3.5 shadow-sm sm:px-4">
      <div className="flex items-center gap-2.5">
        <span aria-hidden="true" className="shrink-0">
          <PoliticianAvatar
            photoUrl={auteur.photoUrl}
            blobPhotoUrl={auteur.blobPhotoUrl}
            fullName={auteur.nom}
            size="sm"
          />
        </span>
        <p className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-sm font-bold">{auteur.nom}</span>
          <span className="block truncate text-xs text-muted-foreground">@{handle}</span>
        </p>
        <SocialIcon icon="bluesky" className={`h-5 w-5 shrink-0 ${BLEU_BLUESKY}`} />
      </div>
      {/* The candidate's words, as written: line breaks kept, long addresses allowed to wrap. */}
      <blockquote
        cite={publication.url}
        className="mt-2.5 flex-1 whitespace-pre-line text-[0.9375rem] leading-relaxed [overflow-wrap:anywhere]"
      >
        {publication.texte}
      </blockquote>
      <p className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
        <time dateTime={publication.date}>{DATE.format(new Date(publication.date))}</time>
        {media && (
          <span className="flex items-center gap-1">
            <span aria-hidden="true">·</span>
            <media.Icone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {media.texte}
          </span>
        )}
      </p>
      <div className="mt-2 border-t border-border text-sm">
        <a
          href={publication.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className={LIEN}
        >
          Lire sur Bluesky
          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="sr-only"> (nouvel onglet)</span>
        </a>
      </div>
    </li>
  );
}

/**
 * The candidate's latest Bluesky posts, set apart from everything Poligraph checked: dashed
 * frame, the logo of the network, its own title, and `data-nosnippet` so a search engine never
 * quotes these words as Poligraph's. Server-rendered text; nothing is loaded from the network in
 * the browser, the portrait is the one of the fiche.
 */
export function CandidatePublications({
  publications,
  auteur,
}: {
  publications: PublicationsCandidat;
  auteur: AuteurPublications;
}) {
  return (
    <section
      aria-labelledby="publications-titre"
      data-nosnippet=""
      className="space-y-3 rounded-xl border-2 border-dashed border-border bg-muted/30 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span
          aria-hidden="true"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-card"
        >
          <SocialIcon icon="bluesky" className={`h-[1.125rem] w-[1.125rem] ${BLEU_BLUESKY}`} />
        </span>
        <h2
          id="publications-titre"
          className="min-w-0 flex-1 basis-56 font-display text-lg font-extrabold leading-tight"
        >
          Publications du candidat,{" "}
          <span className="text-muted-foreground-strong">non vérifiées par Poligraph</span>
        </h2>
        <a
          href={publications.profilUrl}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-sm font-semibold text-primary"
        >
          <span className="[overflow-wrap:anywhere]">Voir le compte sur Bluesky</span>
          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="sr-only"> (nouvel onglet)</span>
        </a>
      </div>

      <ul className="grid gap-2.5 sm:grid-cols-3 sm:gap-3">
        {publications.publications.map((publication) => (
          <Carte
            key={publication.id}
            publication={publication}
            auteur={auteur}
            handle={publications.handle}
          />
        ))}
      </ul>

      <p className="flex items-start gap-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          Dernières publications écrites du compte Bluesky @{publications.handle}, lié depuis le
          site de la campagne. Poligraph les affiche telles quelles, sans les choisir ni les
          vérifier. Images, vidéos, réponses et republications ne sont pas reprises.{" "}
          <ReportLink className="inline-flex min-h-11 items-center underline hover:text-primary" />
        </span>
      </p>
    </section>
  );
}

/** Async wrapper for its own Suspense boundary: no account or no answer, no block. */
export async function CandidatePublicationsSection({
  slug,
  auteur,
}: {
  slug: string;
  auteur: AuteurPublications;
}) {
  const publications = await getPublicationsCandidat(slug);
  return publications ? (
    <CandidatePublications publications={publications} auteur={auteur} />
  ) : null;
}
