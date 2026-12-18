import { SECTION, SECTION_TITRE } from "@/components/territoires/classes";

/** Titled section of a territory page. Its heading id lets the summary anchor to it. */
export function SectionCard({
  id,
  title,
  action,
  children,
}: {
  id?: string;
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  const headingId = id ? `${id}-titre` : undefined;
  return (
    <section id={id} aria-labelledby={headingId} className={SECTION}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={headingId} className={SECTION_TITRE}>
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
