import type { Metadata } from "next";
import Link from "next/link";
import { getCommuneConseilCible } from "@/lib/data/territoire-conseil";
import { territoireCommuneConseilPath } from "@/lib/territoires/paths";
import { ConseilSignalementForm } from "./ConseilSignalementForm";

export const metadata: Metadata = {
  title: "Signaler un document du conseil municipal",
  description:
    "Indiquez le lien vers l'ordre du jour, la liste des délibérations, le procès-verbal ou la vidéo d'une séance du conseil municipal.",
  robots: { index: false, follow: true },
};

const LIEN = "text-primary underline underline-offset-2";
const INSEE_CODE = /^(?:\d{5}|2[AB]\d{3})$/;

export default async function SignalerConseilPage({
  searchParams,
}: {
  searchParams: Promise<{ commune?: string | string[] }>;
}) {
  const { commune: brut } = await searchParams;
  const valeur = Array.isArray(brut) ? brut[0] : brut;
  const code = valeur && INSEE_CODE.test(valeur) ? valeur : null;
  const commune = code ? await getCommuneConseilCible(code) : null;

  return (
    <main className="container mx-auto max-w-2xl px-4 py-12">
      <h1 className="mb-3 title-page">Signaler un document du conseil municipal</h1>

      {!commune || !commune.ouverte ? (
        <div className="space-y-3 text-muted-foreground">
          <p>
            {commune
              ? `Cette page n'est pas encore ouverte pour ${commune.name} : elle concerne pour l'instant les communes de 10 000 habitants et plus.`
              : "Aucune commune n'est indiquée."}
          </p>
          <p>
            Pour une autre remarque, le{" "}
            <Link href="/signaler" className={LIEN} rel="nofollow">
              formulaire de signalement
            </Link>{" "}
            reste ouvert.
          </p>
        </div>
      ) : (
        <>
          <p className="mb-2 text-muted-foreground">
            Commune : <strong className="text-foreground">{commune.name}</strong>. Vous avez trouvé
            l{"'"}ordre du jour, la liste des délibérations, le procès-verbal ou la vidéo d{"'"}une
            séance ? Indiquez le lien. Après vérification par l{"'"}équipe, il apparaîtra sur la{" "}
            <Link
              href={territoireCommuneConseilPath(commune.inseeCode, commune.name)}
              className={LIEN}
            >
              page du conseil municipal
            </Link>
            .
          </p>
          <ul className="mb-8 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Uniquement des documents publiés par la commune ou sa chaîne officielle.</li>
            <li>Aucun texte libre n{"'"}est publié : seulement le lien, le type et la date.</li>
            <li>Aucune donnée personnelle n{"'"}est demandée ni conservée.</li>
          </ul>
          <ConseilSignalementForm
            commune={commune.inseeCode}
            aujourdhui={new Date().toISOString().slice(0, 10)}
          />
        </>
      )}
    </main>
  );
}
