"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Play } from "lucide-react";
import { youtubeShortUrl } from "@/config/youtube";
import { cn } from "@/lib/utils";

interface YoutubeShortPlayerProps {
  videoId: string;
  title: string;
  /** Affiche servie par le site (`public/`), jamais par YouTube. Sans elle, un fond uni. */
  poster?: string;
  /** Largeur d'affichage de l'affiche, pour que le navigateur choisisse la bonne taille. */
  posterSizes?: string;
  /** Légende visible sous la vidéo, avant le lien vers YouTube. */
  caption?: string;
}

// Aucune requête vers YouTube avant le clic : l'affiche éventuelle vient du site, l'iframe
// n'existe qu'ensuite.
export function YoutubeShortPlayer({
  videoId,
  title,
  poster,
  posterSizes = "320px",
  caption,
}: YoutubeShortPlayerProps) {
  const [playing, setPlaying] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  // Le bouton disparaît au clic : sans cela, le focus clavier retombe sur le corps de la page.
  useEffect(() => {
    if (playing) iframeRef.current?.focus();
  }, [playing]);

  return (
    <section aria-label={`Vidéo : ${title}`} className="w-full max-w-[320px]">
      <div className="relative aspect-[9/16] overflow-hidden rounded-lg bg-[#002654]">
        {playing ? (
          <iframe
            ref={iframeRef}
            title={title}
            src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`}
            allow="autoplay; encrypted-media"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute inset-0 size-full border-0"
          />
        ) : (
          <button
            type="button"
            onClick={() => setPlaying(true)}
            className="group absolute inset-0 flex flex-col items-center justify-center gap-3 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-white"
          >
            {poster && (
              <Image
                src={poster}
                alt=""
                fill
                sizes={posterSizes}
                className="object-cover transition-opacity group-hover:opacity-90"
              />
            )}
            <span
              className={
                poster
                  ? "relative flex items-center gap-2 rounded-full bg-black/75 px-4 py-2.5"
                  : "flex flex-col items-center gap-3"
              }
            >
              <Play className={poster ? "size-5 fill-current" : "size-12"} aria-hidden="true" />
              <span className="text-sm font-medium">
                Lire la vidéo<span className="sr-only"> : {title}</span>
              </span>
            </span>
          </button>
        )}
      </div>
      {caption && <p className="mt-2 text-sm font-semibold leading-snug">{caption}</p>}
      <a
        href={youtubeShortUrl(videoId)}
        target="_blank"
        rel="noopener noreferrer"
        className={cn("inline-flex min-h-11 items-center text-sm link-inline", !caption && "mt-2")}
      >
        Voir sur YouTube
        <span className="sr-only"> : {title} (ouvre un nouvel onglet)</span>
      </a>
    </section>
  );
}
