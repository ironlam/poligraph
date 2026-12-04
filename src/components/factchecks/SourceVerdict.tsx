interface SourceVerdictProps {
  source: string;
  /** The newsroom's own wording, as imported ("Plutôt faux", "C'est plus compliqué", a sentence...). */
  verdict: string;
  /** Poligraph's label for the rating: the wording shows only when it says something else. */
  ratingLabel?: string;
}

/** Case, accents, punctuation and spacing aside, so "Plutôt faux." matches "Plutôt faux". */
function normalise(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * The newsroom's verdict, in its own words, under Poligraph's normalised badge.
 *
 * The badge maps every outlet onto one scale ("C'est plus compliqué" becomes "Invérifiable",
 * "En partie vrai" becomes "Partiellement vrai"). Showing the original wording keeps the verdict
 * attributed to the newsroom that wrote it, and lets the reader see how it was normalised.
 */
export function SourceVerdict({ source, verdict, ratingLabel }: SourceVerdictProps) {
  const text = verdict.trim();
  if (!text) return null;
  if (ratingLabel && normalise(text) === normalise(ratingLabel)) return null;

  const sourceName = source.trim();

  return (
    <p className="text-sm text-muted-foreground">
      {sourceName ? (
        <>
          Verdict de <span className="font-medium text-foreground">{sourceName}</span>
        </>
      ) : (
        "Verdict d'origine"
      )}{" "}
      : &laquo;&nbsp;{text}&nbsp;&raquo;
    </p>
  );
}
