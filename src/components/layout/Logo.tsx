type LogoProps = {
  size?: number;
  withWordmark?: boolean;
  /** Extra classes on the wordmark, e.g. to hide it where the header runs out of room */
  wordmarkClassName?: string;
  className?: string;
};

// The mark is drawn inline rather than loaded from /logo.svg and /logo-inverse.svg: as files, both
// theme variants were requested (and revalidated, max-age=0) on every page view, two CDN requests
// per page for a 2 KB drawing. The public files stay for the press kit.
const NAVY = "#002654";
const RED = "#ed2939";
const WHITE = "#ffffff";

function MarkLight({ size, className }: { size: number; className: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 900 900"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d="M450 630 L240 592 L266 704 L450 712 Z" fill={NAVY} />
      <path d="M450 630 L660 592 L634 704 L450 712 Z" fill={NAVY} />
      <path d="M450 638 L258 604 L280 692 L450 700 Z" fill={WHITE} />
      <path d="M450 638 L642 604 L620 692 L450 700 Z" fill={WHITE} />
      <path d="M440 626 L460 626 L460 714 L440 714 Z" fill={RED} />
      <path d="M330 238 L360 150 L410 233 Z" fill={NAVY} />
      <path d="M570 238 L540 150 L490 233 Z" fill={NAVY} />
      <ellipse cx="450" cy="352" rx="190" ry="160" fill={NAVY} />
      <ellipse cx="450" cy="498" rx="158" ry="150" fill={NAVY} />
      <circle cx="372" cy="342" r="70" fill={WHITE} />
      <circle cx="528" cy="342" r="70" fill={WHITE} />
      <circle cx="372" cy="352" r="32" fill={NAVY} />
      <circle cx="528" cy="352" r="32" fill={NAVY} />
      <circle cx="360" cy="340" r="10" fill={WHITE} />
      <circle cx="540" cy="340" r="10" fill={WHITE} />
      <path d="M450 372 L424 408 L476 408 Z" fill={RED} />
    </svg>
  );
}

function MarkDark({ size, className }: { size: number; className: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 900 900"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d="M450 672 L262 638 L282 722 L450 730 Z" fill={WHITE} />
      <path d="M450 672 L638 638 L618 722 L450 730 Z" fill={WHITE} />
      <path d="M440 660 L460 660 L460 744 L440 744 Z" fill={RED} />
      <path d="M330 238 L360 150 L410 233 Z" fill={WHITE} />
      <path d="M570 238 L540 150 L490 233 Z" fill={WHITE} />
      <ellipse cx="450" cy="352" rx="190" ry="160" fill={WHITE} />
      <ellipse cx="450" cy="490" rx="156" ry="140" fill={WHITE} />
      <circle cx="372" cy="342" r="70" fill={NAVY} />
      <circle cx="528" cy="342" r="70" fill={NAVY} />
      <circle cx="372" cy="350" r="30" fill={WHITE} />
      <circle cx="528" cy="350" r="30" fill={WHITE} />
      <path d="M450 372 L424 408 L476 408 Z" fill={RED} />
    </svg>
  );
}

export function Logo({ size = 40, withWordmark = false, wordmarkClassName, className }: LogoProps) {
  return (
    <span className={["flex items-center gap-3", className].filter(Boolean).join(" ")}>
      <span className="shrink-0" style={{ width: size, height: size }}>
        <MarkLight size={size} className="block dark:hidden" />
        <MarkDark size={size} className="hidden dark:block" />
      </span>
      {withWordmark && (
        <span
          aria-hidden="true"
          className={[
            "font-display font-extrabold tracking-[-0.02em] text-primary text-xl",
            wordmarkClassName,
          ]
            .filter(Boolean)
            .join(" ")}
        >
          Poligraph
        </span>
      )}
    </span>
  );
}
