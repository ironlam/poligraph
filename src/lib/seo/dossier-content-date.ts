/** Sync cursors are not publication dates. Unknown dates are omitted, never replaced by now. */
export function dossierContentDate(
  dossier: {
    filingDate: Date | null;
    adoptionDate: Date | null;
    summaryDate: Date | null;
    timeline: unknown;
  },
  lastVote: Date | null
): Date | undefined {
  const dates: number[] = [];
  function collect(value: unknown): void {
    if (!Array.isArray(value)) return;
    for (const entry of value) {
      if (!entry || typeof entry !== "object") continue;
      if ("date" in entry && typeof entry.date === "string") add(new Date(entry.date));
      if ("children" in entry) collect(entry.children);
    }
  }
  function add(date: Date | null) {
    if (date && Number.isFinite(date.getTime())) dates.push(date.getTime());
  }
  add(dossier.filingDate);
  add(dossier.adoptionDate);
  add(dossier.summaryDate);
  add(lastVote);
  collect(dossier.timeline);
  return dates.length ? new Date(Math.max(...dates)) : undefined;
}
