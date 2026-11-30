interface ContentEvent {
  status: string;
  publishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface AffairContentDates {
  createdAt: Date;
  updatedAt: Date;
  verifiedAt: Date | null;
  events: readonly ContentEvent[];
}

/** Page dates describe publication activity, never the date of the judicial facts.
 * A future hearing must not date the page in the future. Drafts are private.
 */
export function getAffairContentDates(affair: AffairContentDates) {
  const publishedAt = affair.verifiedAt ?? affair.createdAt;
  let modifiedAt = new Date(Math.max(publishedAt.getTime(), affair.updatedAt.getTime()));
  for (const event of affair.events) {
    if (event.status !== "PUBLISHED") continue;
    modifiedAt = new Date(
      Math.max(
        modifiedAt.getTime(),
        (event.publishedAt ?? event.createdAt).getTime(),
        event.updatedAt.getTime()
      )
    );
  }
  return { publishedAt, modifiedAt };
}
