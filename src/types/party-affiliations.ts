/** Party as the admin affiliation forms receive it. */
export interface Party {
  id: string;
  name: string;
  shortName: string;
  color: string | null;
}

/** How a new affiliation relates to the open one: closed by an end date, successor, or parallel. */
export type AffiliationMode = "closed" | "succeeds" | "parallel";
