import Link from "next/link";
import { BRAND_NAVY, BRAND_PAGE, BRAND_RED } from "@/config/brand";
import { TERRITOIRES_PATH, territoireCommunePath } from "@/lib/territoires/paths";

const FIL = "inline-flex min-h-11 items-center underline underline-offset-2 md:min-h-0";

/**
 * Header of a sub-page of a commune (decisions, elections, conseil): the breadcrumb back to the
 * commune and the title of the sub-page, which keeps the commune in it.
 */
export function CommuneSousPageBandeau({
  inseeCode,
  name,
  titre,
}: {
  inseeCode: string;
  name: string;
  titre: string;
}) {
  return (
    <header className="text-white" style={{ backgroundColor: BRAND_NAVY }}>
      <div className="flex h-1" aria-hidden="true">
        <div className="flex-1" style={{ backgroundColor: BRAND_NAVY }} />
        <div className="flex-1" style={{ backgroundColor: BRAND_PAGE }} />
        <div className="flex-1" style={{ backgroundColor: BRAND_RED }} />
      </div>
      <div className="container mx-auto max-w-6xl px-4 py-4 md:py-6">
        <nav aria-label="Fil d'Ariane" className="text-sm text-white/85">
          <ol className="flex flex-wrap items-center gap-x-2">
            <li>
              <Link href={TERRITOIRES_PATH} prefetch={false} className={FIL}>
                Territoires
              </Link>
            </li>
            <li aria-hidden="true">›</li>
            <li>
              <Link href={territoireCommunePath(inseeCode, name)} prefetch={false} className={FIL}>
                {name}
              </Link>
            </li>
          </ol>
        </nav>
        <h1 className="mt-2 break-words font-display text-2xl font-extrabold tracking-tight md:text-4xl">
          {titre}
        </h1>
      </div>
    </header>
  );
}
