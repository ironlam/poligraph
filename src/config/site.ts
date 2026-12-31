import { clientEnv } from "./env/client";

export const SITE_URL = clientEnv.NEXT_PUBLIC_SITE_URL || "https://poligraph.fr";

export const SITE_HOSTNAME = new URL(SITE_URL).hostname;

export const USER_AGENT = `Poligraph/1.0 (${SITE_URL})`;

/** Data reuse terms (database producer right). Wording: src/components/legal/DataReuseTerms.tsx. */
export const DATA_REUSE_TERMS_PATH = "/docs/api#licence";

/** Page of the publisher on data.gouv.fr, where the ODbL datasets are listed. */
export const DATA_GOUV_ORGANIZATION_URL =
  "https://www.data.gouv.fr/organizations/association-sankofa";
