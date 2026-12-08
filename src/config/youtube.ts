// Chaîne YouTube de Poligraph et vidéos rattachées aux pages du site.
// Ajouter une vidéo = une ligne ici, puis un déploiement (pas de champ en base pour l'instant).

export const YOUTUBE_CHANNEL_URL = "https://www.youtube.com/@poligraph_fr";

/** Un identifiant de vidéo YouTube : 11 caractères, jamais une URL libre. */
export const YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

/** Slug du scrutin -> identifiant de la vidéo qui l'explique. */
export const SCRUTIN_VIDEOS: Readonly<Record<string, string>> = {
  // Amendement n° 1358 de M. Lhardit (taxe au gigaoctet), adopté 11 voix contre 10.
  "2026-10-30-l-amendement-n-1358-de-m-lhardit-apres-l-article-15-examen-prioritair": "0D3Oys-MlEs",
};

/** Short « Pourquoi faut-il 500 signatures pour être candidat ? », lié depuis la méthode des parrainages. */
export const PARRAINAGES_VIDEO_ID = "nuOkvIa2V2I";

/**
 * Un Short de la chaîne rattaché à une page, avec ce qu'il faut pour l'afficher sans appeler
 * YouTube avant le clic (affiche servie par le site) et pour le décrire aux moteurs (VideoObject).
 */
export type ChannelShort = {
  id: string;
  title: string;
  /** Résumé factuel, repris dans les données structurées. */
  description: string;
  /** Date de mise en ligne sur YouTube, AAAA-MM-JJ. */
  uploadDate: string;
  /** Affiche 540 × 960 servie depuis `public/`, extraite de la vidéo. */
  poster: string;
};

/** « Les origines » n° 3, le 49.3 en deux parties, montré sur le repère du 49.3. */
export const ARTICLE_49_3_SHORTS: readonly ChannelShort[] = [
  {
    id: "JY3quiXrjfQ",
    title: "Pourquoi le 49.3 existe ? (1/2)",
    description:
      "D'où vient l'article 49.3 : l'instabilité des gouvernements de la IVe République, la " +
      "proposition de Félix Gaillard en 1958, puis son entrée dans la Constitution de la Ve " +
      "République.",
    uploadDate: "2026-11-08",
    poster: "/videos/JY3quiXrjfQ.webp",
  },
  {
    id: "HVP0Sm0YyTM",
    title: "Le 49.3 en pratique : plus de 100 recours, une seule censure (2/2)",
    description:
      "Comment fonctionne le 49.3 : le premier recours de Michel Debré en 1959, le record de " +
      "Michel Rocard, la limite posée en 2008, puis la seule motion de censure adoptée après un " +
      "49.3, contre le gouvernement Barnier le 4 décembre 2024.",
    uploadDate: "2026-11-09",
    poster: "/videos/HVP0Sm0YyTM.webp",
  },
];

export function youtubeShortUrl(videoId: string): string {
  return `https://www.youtube.com/shorts/${videoId}`;
}

export function getScrutinVideoId(slug: string | null | undefined): string | null {
  if (!slug || !Object.hasOwn(SCRUTIN_VIDEOS, slug)) return null;
  return SCRUTIN_VIDEOS[slug] ?? null;
}
