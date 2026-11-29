/**
 * Une personne de l'index local de la palette. Même forme que
 * `GlobalSearchResponse.politicians`, pour que la palette rende les deux sources pareil,
 * plus `score` (notoriété 0-1000) pour départager les résultats locaux.
 */
export interface PopularPolitician {
  slug: string;
  fullName: string;
  photoUrl: string | null;
  party: string | null;
  partyColor: string | null;
  mandate: string | null;
  hasProbityConviction: boolean;
  hasPoliticalFinancingConviction: boolean;
  score: number;
}

export interface PopularIndexResponse {
  politicians: PopularPolitician[];
}
