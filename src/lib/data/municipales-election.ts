import { cache } from "react";
import { db } from "@/lib/db";

/** Dates and title of the 2026 municipal election, for its landing page. One read per request. */
export const getMunicipales2026Election = cache(async function getMunicipales2026Election() {
  return db.election.findUnique({
    where: { slug: "municipales-2026" },
    select: {
      id: true,
      round1Date: true,
      round2Date: true,
      dateConfirmed: true,
      title: true,
    },
  });
});
