interface ChapterHeadingProps {
  number: number;
  id: string;
  children: React.ReactNode;
}

/** Numbered chapter title of the scrutin page: « 1 Où en est le texte ? ». */
export function ChapterHeading({ number, id, children }: ChapterHeadingProps) {
  return (
    <div className="mb-4 mt-10 flex items-center gap-3">
      <span
        aria-hidden="true"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary font-display text-sm font-extrabold text-primary-foreground"
      >
        {number}
      </span>
      <h2 id={id} className="font-display text-xl font-extrabold tracking-tight">
        {children}
      </h2>
      <span aria-hidden="true" className="h-px flex-1 bg-border" />
    </div>
  );
}
