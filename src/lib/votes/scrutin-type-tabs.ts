import type { ScrutinType } from "@/generated/prisma";

/** `?type=` of the votes listing: no value means every scrutin except amendments. */
export const SCRUTIN_TYPE_TABS: Record<string, { type?: ScrutinType; excludeType?: ScrutinType }> =
  {
    votes: { excludeType: "AMENDEMENT" },
    amendements: { type: "AMENDEMENT" },
  };
