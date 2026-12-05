import { Fold } from "@/components/ui/Fold";

/**
 * Reading note of the participation page. One sentence stays visible; the list and the caveats
 * are folded (and served), so the note no longer fills the first phone screen before any figure.
 */
export function ParliamentaryWorkCallout() {
  return (
    <div className="rounded-lg border border-blue-200 bg-blue-50/50 dark:border-blue-800 dark:bg-blue-950/30 p-4 mb-8">
      <p className="text-sm font-bold text-blue-900 dark:text-blue-200 mb-1">
        Comprendre la participation parlementaire
      </p>
      <p className="text-sm text-blue-800 dark:text-blue-300 leading-relaxed">
        Le travail d&apos;un parlementaire ne se résume pas aux votes en séance plénière.
      </p>
      <Fold summary="En savoir plus" className="mt-1">
        <div className="text-sm text-blue-800 dark:text-blue-300 leading-relaxed">
          <p>L&apos;activité parlementaire comprend notamment :</p>
          <ul className="mt-2 space-y-1">
            <li>
              <strong>Commissions</strong> : travail de fond sur les textes de loi
            </li>
            <li>
              <strong>Hémicycle</strong> : débats et votes en séance publique
            </li>
            <li>
              <strong>Circonscription</strong> : permanences et travail de terrain
            </li>
            <li>
              <strong>Questions au gouvernement</strong> : contrôle de l&apos;exécutif
            </li>
            <li>
              <strong>Missions et rapports</strong> : commissions d&apos;enquête, rapports
              thématiques
            </li>
          </ul>
          <p className="mt-3 pt-3 border-t border-blue-200 dark:border-blue-700">
            Le taux de participation mesure uniquement la présence lors des scrutins solennels en
            séance publique. Un taux bas ne signifie pas nécessairement un parlementaire inactif :
            certains élus sont très investis en commission ou dans leur circonscription.
          </p>
          <p className="mt-2">
            De plus, certaines fonctions (présidents de commission, questeurs, membres du Bureau)
            impliquent des responsabilités qui peuvent éloigner de l&apos;hémicycle. Les votes par
            délégation ne sont pas toujours comptabilisés individuellement.
          </p>
        </div>
      </Fold>
    </div>
  );
}
