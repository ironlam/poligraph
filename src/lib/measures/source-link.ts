import {
  formatTimecode,
  isVideoSource,
  isYouTubeUrl,
  videoSourceHref,
} from "@/config/video-source";

/** What a public link to a measure source opens, and what its label may promise. */
export function measureSourceLink(source: { url: string; startAtSeconds: number | null }): {
  href: string;
  label: string;
  timecode: string | null;
  isVideo: boolean;
} {
  const timecode = source.startAtSeconds == null ? null : formatTimecode(source.startAtSeconds);
  // Only YouTube opens at the passage. Elsewhere the link opens the page, so the label must not
  // promise a jump the player will not make.
  const jumpsToPassage = timecode !== null && isYouTubeUrl(source.url);
  return {
    href: videoSourceHref(source.url, source.startAtSeconds),
    label: jumpsToPassage
      ? `Voir le passage à ${timecode}`
      : timecode
        ? `Consulter la vidéo (passage à ${timecode})`
        : "Consulter la source",
    timecode,
    isVideo: isVideoSource(source.url, source.startAtSeconds),
  };
}
