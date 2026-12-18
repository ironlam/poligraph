import { euros } from "@/lib/budget/explorer";

const europePdf = "https://www.europarl.europa.eu/pdf/meps/geaDeclarations/10/";
const annualReports = [
  { name: "Raphaël Glucksmann", amount: 70054, pdf: "197694/20260819_197694_Type3.PDF" },
  { name: "Thomas Pellerin-Carlin", amount: 58903.4, pdf: "256903/20260317_256903_Type3.PDF" },
  { name: "Anthony Smith", amount: 50388, pdf: "256910/20260121_256910_Type2.PDF" },
  { name: "Aurore Lalucq", amount: 45396.02, pdf: "197697/20260506_197697_Type3.PDF" },
];

const semesterReports = [
  { name: "Marie Toussaint", amount: 49349, pdf: "97236/20260902_97236_Type3.PDF" },
  { name: "Raphaël Glucksmann", amount: 29320, pdf: "197694/20260820_197694_Type3.PDF" },
  { name: "Aurore Lalucq", amount: 23522, pdf: "197697/20261015_197697_Type3.PDF" },
  { name: "Thomas Pellerin-Carlin", amount: 20008, pdf: "256903/20261111_256903_Type3.PDF" },
];
const cityResponses = {
  "75056": {
    name: "Paris",
    text: "La Ville a communiqué à des journalistes les pièces de 2017 relatives à Anne Hidalgo. Pour ses seuls frais de représentation, le JDD rapporte une enveloppe de 19 720 € et un reliquat restitué de 34,53 €, soit 19 685,47 € utilisés. Ce montant de 2017 est distinct du relevé municipal des déplacements de 2020 à 2023.",
    source: "https://www.conseil-etat.fr/fr/arianeweb/CE/decision/2023-02-08/452521",
    label: "Décision du Conseil d’État du 8 février 2023",
  },
  "13055": {
    name: "Marseille",
    text: "La mairie a transmis les pièces relatives aux frais du maire en octobre 2024. Le courrier reste public. Le lien de transfert des sept fichiers a expiré.",
    source: "https://madada.fr/request/notes_de_frais_du_maire_de_marse#incoming-10095",
    label: "Courrier de la Ville et lien de transmission",
  },
};

export function MunicipalSource({ code }: { code?: string }) {
  const entry = code === "75056" || code === "13055" ? cityResponses[code] : undefined;
  return entry ? (
    <p className="text-sm">
      {entry.name} · {entry.text}{" "}
      <a className="text-link underline" href={entry.source}>
        {entry.label}
      </a>
      {code === "75056" && (
        <>
          {" "}
          ·{" "}
          <a
            className="text-link underline"
            href="https://www.lejdd.fr/politique/exclusif-ce-que-revelent-les-notes-de-frais-danne-hidalgo-133761"
          >
            Enquête du JDD sur les documents communiqués
          </a>
        </>
      )}
    </p>
  ) : null;
}

export function PublishedStatements() {
  return (
    <section id="bilans-parlementaires" className="scroll-mt-24 space-y-4">
      <h2 className="font-display text-2xl font-bold">Frais publiés par les parlementaires</h2>
      <p>
        Ces bilans volontaires couvrent des périodes et des enveloppes précises. Les bilans
        ci-dessous donnent des montants par poste, sans décompte des notes de frais.
      </p>
      <h3 className="font-display text-xl font-bold">
        Parlement européen · indemnité de frais généraux
      </h3>
      <p>
        Chaque tableau compare les élus français dont nous avons retrouvé un bilan chiffré couvrant
        toute la période indiquée. Chaque PDF contient la déclaration et son annexe.{" "}
        <a
          className="text-link underline"
          href="https://www.europarl.europa.eu/at-your-service/fr/transparency/general-expenditure-allowance"
        >
          Publication volontaire des frais généraux
        </a>
      </p>
      <EuropeanTable period="Année 2025" reports={annualReports} />
      <EuropeanTable period="Premier semestre 2026" reports={semesterReports} />
      <p className="text-sm">
        Les rapports semestriels présentent la répartition des dépenses arrondie à l’euro. Certains
        élus publient une attestation sans montant, comme{" "}
        <a className="text-link underline" href={europePdf + "197529/20261026_197529_Type1.PDF"}>
          celle de Leila Chaibi (PDF)
        </a>
        .
      </p>
      <h3 className="font-display text-xl font-bold">Sénat · exercice 2025</h3>
      <p>
        Guillaume Gontard publie un total de <strong>{euros(109626.96)}</strong> et le détail par
        poste, dont la permanence, les déplacements et l’hébergement.{" "}
        <a
          className="text-link underline"
          href="https://guillaume-gontard.fr/mes-frais-de-mandat-2025"
        >
          Tableau publié par le sénateur
        </a>{" "}
        ·{" "}
        <a
          className="text-link underline"
          href="https://www.senat.fr/connaitre-le-senat/role-et-fonctionnement/les-frais-de-mandat.html"
        >
          Règles et contrôle au Sénat
        </a>
      </p>
      <h3 className="font-display text-xl font-bold">Assemblée nationale · juin à octobre 2017</h3>
      <p>
        Loïc Prud’homme publie <strong>{euros(20896.7)}</strong> de dépenses au titre de l’ancienne
        indemnité représentative de frais de mandat. Son tableau porte sur les cinq premiers mois de
        son mandat.{" "}
        <a
          className="text-link underline"
          href="https://loicprudhomme.fr/assemblee-nationale/utilisation-de-lenveloppe-de-frais-de-mandat/"
        >
          Bilan publié par le député
        </a>{" "}
        ·{" "}
        <a
          className="text-link underline"
          href="https://loicprudhomme.fr/wp-content/uploads/2025/04/IRFM-2017.jpg"
        >
          Tableau détaillé
        </a>{" "}
        ·{" "}
        <a
          className="text-link underline"
          href="https://www.assemblee-nationale.fr/dyn/synthese/deputes-groupes-parlementaires/la-situation-materielle-du-depute"
        >
          Règles actuelles de l’Assemblée
        </a>
      </p>
    </section>
  );
}

function EuropeanTable({ period, reports }: { period: string; reports: typeof annualReports }) {
  return (
    <table className="w-full text-sm">
      <caption className="pb-2 text-left font-semibold">{period}</caption>
      <thead>
        <tr className="border-b">
          <th className="text-left">Élu</th>
          <th className="text-right">Dépenses déclarées</th>
          <th>Source</th>
        </tr>
      </thead>
      <tbody>
        {[...reports]
          .sort((a, b) => b.amount - a.amount)
          .map((r) => (
            <tr key={r.pdf} className="border-b">
              <th scope="row" className="py-2 text-left font-normal">
                {r.name}
              </th>
              <td className="text-right tabular-nums">{euros(r.amount)}</td>
              <td className="text-center">
                <a
                  className="text-link underline"
                  href={europePdf + r.pdf}
                  aria-label={"Déclaration de " + r.name + " (PDF)"}
                >
                  Bilan (PDF)
                </a>
              </td>
            </tr>
          ))}
      </tbody>
    </table>
  );
}
