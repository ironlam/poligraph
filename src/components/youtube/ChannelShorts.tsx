import { Clapperboard } from "lucide-react";
import { ChapterHeading } from "@/components/ui/ChapterHeading";
import { VideoObjectJsonLd } from "@/components/seo/JsonLd";
import { SITE_URL } from "@/config/site";
import { YOUTUBE_CHANNEL_URL, youtubeShortUrl, type ChannelShort } from "@/config/youtube";
import { YoutubeShortPlayer } from "./YoutubeShortPlayer";

interface ChannelShortsProps {
  shorts: readonly ChannelShort[];
  id: string;
  title: string;
  intro?: string;
}

// Une rangée de Shorts de la chaîne sous le contenu d'une page. Deux colonnes dès le mobile, pour
// qu'une série en deux parties tienne sur un écran au lieu d'allonger la page.
export function ChannelShorts({ shorts, id, title, intro }: ChannelShortsProps) {
  if (shorts.length === 0) return null;
  return (
    <section aria-labelledby={id} className="border-b border-border py-8">
      <VideoObjectJsonLd
        videos={shorts.map((short) => ({
          name: short.title,
          description: short.description,
          uploadDate: short.uploadDate,
          thumbnailUrls: [`${SITE_URL}${short.poster}`],
          url: youtubeShortUrl(short.id),
          embedUrl: `https://www.youtube-nocookie.com/embed/${short.id}`,
        }))}
      />
      <ChapterHeading icon={Clapperboard} id={id} title={title} className="mt-0" />
      {intro && (
        <p className="mt-2 max-w-[76ch] text-sm leading-relaxed text-muted-foreground">{intro}</p>
      )}
      <ul className="mt-4 grid max-w-[520px] grid-cols-2 gap-3 sm:gap-5">
        {shorts.map((short) => (
          <li key={short.id} className="min-w-0">
            <YoutubeShortPlayer
              videoId={short.id}
              title={short.title}
              poster={short.poster}
              posterSizes="(min-width: 640px) 250px, 45vw"
              caption={short.title}
            />
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">
        Rien n&apos;est chargé depuis YouTube avant le clic sur « Lire la vidéo ».{" "}
        <a
          href={YOUTUBE_CHANNEL_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="link-inline inline-flex min-h-11 items-center"
        >
          La chaîne Poligraph<span className="sr-only"> (ouvre un nouvel onglet)</span>
        </a>
      </p>
    </section>
  );
}
