import Link from "next/link";
import type { CommuneVoisine } from "@/lib/data/territoire-voisines";
import { territoireCommunePath } from "@/lib/territoires/paths";
import { SECTION, SECTION_TITRE } from "@/components/territoires/classes";

/** « Communes proches »: the nearest communes of the department that have a full page. */
export function CommunesVoisines({ communes }: { communes: CommuneVoisine[] }) {
  if (communes.length === 0) return null;
  return (
    <nav aria-labelledby="voisines-titre" className={SECTION}>
      <h2 id="voisines-titre" className={`mb-2 ${SECTION_TITRE}`}>
        Communes proches
      </h2>
      <ul className="text-sm">
        {communes.map((c) => (
          <li key={c.inseeCode}>
            <Link
              href={territoireCommunePath(c.inseeCode, c.name)}
              prefetch={false}
              className="inline-flex min-h-11 items-center underline underline-offset-2 hover:text-primary"
            >
              {c.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
