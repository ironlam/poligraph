import { describe, expect, it } from "vitest";
import {
  campaignPersonKey,
  decodeArcomFile,
  monthTokenOfTitle,
  parseCampaignLong,
  parseCampaignPeriod,
  parseDuration,
  parseMonthlyMatrix,
  resolveMonthlyPeriods,
  SpeakingTimeShapeError,
  speakingTimePersonKey,
} from "./parse";

// Shape of the monthly personality files (data.gouv.fr, 2025), cut to two antennas.
const MONTHLY = [
  '"";Appartenance;TF1;TF1;France Inter;France Inter',
  '"";-;Télévision;Télévision;Radio;Radio',
  "Type d'émission;-;JTF;MAG;JTF;PROG",
  "ATTAL Gabriel;Renaissance;00:10:05;-;00:00:40;01:02:03",
  "LE PEN Marine;Rassemblement national;-;-;-;-",
  "BÉTHUNE Élise;-;00:00:30;00:00:00;-;-",
].join("\n");

// Shape of the 2022 presidential campaign files (long format), cut down.
const CAMPAIGN = [
  "Service;Circonscription;Candidat;Type de temps;Durée;Pourcentage",
  "TF1;00_NATIONAL;Jean DUPONT;Candidat;00:20:00;10%",
  "TF1;00_NATIONAL;Jean DUPONT;Soutiens;00:05:00;5%",
  "TF1;00_NATIONAL;Jean DUPONT;Total Temps de parole;00:25:00;15%",
  "TF1;00_NATIONAL;Jean DUPONT;Antenne;00:40:00;12%",
  "TF1;00_NATIONAL;Jean DUPONT;Total Temps d'antenne;00:40:00;12%",
  "France 3 Alsace;67_BAS-RHIN;Jean DUPONT;Candidat;00:03:00;1%",
].join("\n");

describe("speakingTimePersonKey", () => {
  it("normalise accents, casse et ponctuation", () => {
    expect(speakingTimePersonKey("BÉTHUNE  Élise-Marie")).toBe("bethune elise marie");
    expect(speakingTimePersonKey("LE PEN Marine")).toBe("le pen marine");
  });
});

describe("campaignPersonKey", () => {
  it("met le nom en tête, comme les fichiers mensuels et les fiches", () => {
    expect(campaignPersonKey("Jean DUPONT")).toBe("dupont jean");
    expect(campaignPersonKey("Marine LE PEN")).toBe(speakingTimePersonKey("LE PEN Marine"));
    expect(campaignPersonKey("Jean-Luc MÉLENCHON")).toBe("melenchon jean luc");
    // Nothing in capitals, or nothing else: the label is kept in its order.
    expect(campaignPersonKey("Jean Dupont")).toBe("jean dupont");
    expect(campaignPersonKey("DUPONT")).toBe("dupont");
  });
});

describe("parseDuration", () => {
  it("lit HH:MM:SS et traite le tiret comme une absence de temps", () => {
    expect(parseDuration("01:02:03")).toBe(3723);
    expect(parseDuration("-")).toBe(0);
    expect(parseDuration("")).toBe(0);
    expect(parseDuration("12 min")).toBeNull();
    expect(parseDuration("00:61:00")).toBeNull();
  });
});

describe("decodeArcomFile", () => {
  it("lit l'UTF-8 et retire le BOM", () => {
    const bytes = new TextEncoder().encode("\uFEFFDurée");
    expect(decodeArcomFile(bytes)).toBe("Durée");
  });

  it("bascule en Windows-1252 quand l'UTF-8 est invalide", () => {
    // "Durée" in Windows-1252: é is 0xE9, invalid alone in UTF-8.
    const bytes = new Uint8Array([0x44, 0x75, 0x72, 0xe9, 0x65]);
    expect(decodeArcomFile(bytes)).toBe("Durée");
  });
});

describe("parseMonthlyMatrix", () => {
  it("produit une ligne par cellule renseignée, sans les tirets ni les zéros", () => {
    const rows = parseMonthlyMatrix(MONTHLY);
    expect(rows).toEqual([
      {
        label: "ATTAL Gabriel",
        affiliation: "Renaissance",
        service: "TF1",
        programType: "JTF",
        seconds: 605,
      },
      {
        label: "ATTAL Gabriel",
        affiliation: "Renaissance",
        service: "France Inter",
        programType: "JTF",
        seconds: 40,
      },
      {
        label: "ATTAL Gabriel",
        affiliation: "Renaissance",
        service: "France Inter",
        programType: "PROG",
        seconds: 3723,
      },
      {
        label: "BÉTHUNE Élise",
        affiliation: null,
        service: "TF1",
        programType: "JTF",
        seconds: 30,
      },
    ]);
  });

  it("refuse un fichier dont les en-têtes ont changé", () => {
    expect(() => parseMonthlyMatrix("Nom;Parti;TF1\nx;y;00:00:01")).toThrow(SpeakingTimeShapeError);
  });

  it("refuse une durée illisible au lieu de l'ignorer", () => {
    const broken = MONTHLY.replace("00:10:05", "10 min");
    expect(() => parseMonthlyMatrix(broken)).toThrow(/Durée illisible/);
  });

  it("refuse une ligne tronquée au lieu de compter des zéros", () => {
    const truncated = MONTHLY.replace(
      "ATTAL Gabriel;Renaissance;00:10:05;-;00:00:40;01:02:03",
      "ATTAL Gabriel;Renaissance;00:10:05"
    );
    expect(() => parseMonthlyMatrix(truncated)).toThrow(/incomplète/);
    expect(() => parseCampaignLong(CAMPAIGN + "\nTF1;00_NATIONAL;Jean DUPONT;Candidat")).toThrow(
      /incomplète/
    );
  });

  it("lit les appartenances connues de l'exécutif", () => {
    const executive = MONTHLY.replace(
      "LE PEN Marine;Rassemblement national;-;-;-;-",
      "MACRON Emmanuel;Président de la République hors débat politique;00:01:00;-;-;-\n" +
        "MACRON Emmanuel;Président de la République en débat politique;00:02:00;-;-;-\n" +
        "LECORNU Sébastien;Premier Ministre;00:03:00;-;-;-\nDUPONT Jean;Ministre;00:04:00;-;-;-"
    );
    const affiliations = parseMonthlyMatrix(executive).map((row) => row.affiliation);
    expect(affiliations).toContain("Président de la République hors débat politique");
    expect(affiliations).toContain("Ministre");
  });

  it("refuse une appartenance de l'exécutif renommée au lieu de la compter comme un parti", () => {
    const renamed = MONTHLY.replace(
      "LE PEN Marine;Rassemblement national;-;-;-;-",
      "DUPONT Jean;Ministre délégué;00:04:00;-;-;-"
    );
    expect(() => parseMonthlyMatrix(renamed)).toThrow(/exécutif inconnue/);
    const government = MONTHLY.replace("Rassemblement national", "Gouvernement");
    expect(() => parseMonthlyMatrix(government)).toThrow(/exécutif inconnue/);
  });

  it("refuse un type d'émission inconnu", () => {
    const broken = MONTHLY.replace(";MAG;", ";DOC;");
    expect(() => parseMonthlyMatrix(broken)).toThrow(SpeakingTimeShapeError);
  });
});

describe("parseCampaignLong", () => {
  it("garde les lignes nationales, sans les totaux", () => {
    expect(parseCampaignLong(CAMPAIGN)).toEqual([
      { label: "Jean DUPONT", service: "TF1", category: "CANDIDAT", seconds: 1200 },
      { label: "Jean DUPONT", service: "TF1", category: "SOUTIENS", seconds: 300 },
      { label: "Jean DUPONT", service: "TF1", category: "ANTENNE", seconds: 2400 },
    ]);
  });

  it("additionne les tranches horaires", () => {
    const sliced = [
      "Service;Circonscription;Candidat;Type de temps;Durée (tranche 6h-9h);Pourcentage;Durée (tranche 18h-24h);Pourcentage",
      "RTL;00_NATIONAL;Jean DUPONT;Candidat;00:01:00;1%;00:02:30;2%",
    ].join("\n");
    expect(parseCampaignLong(sliced)).toEqual([
      { label: "Jean DUPONT", service: "RTL", category: "CANDIDAT", seconds: 210 },
    ]);
  });

  it("refuse un type de temps inconnu", () => {
    const broken = CAMPAIGN.replace(";Soutiens;", ";Invités;");
    expect(() => parseCampaignLong(broken)).toThrow(/Type de temps inconnu/);
  });
});

describe("périodes", () => {
  it("lit le mois et l'année d'un titre mensuel", () => {
    expect(monthTokenOfTitle("TP_Municipales_2026_nov_25_personnalités_politiques.csv")).toEqual({
      month: 11,
      year: 2025,
    });
    expect(monthTokenOfTitle("TP_Municipales_2026_déc_personnalités_politiques.csv")).toEqual({
      month: 12,
      year: null,
    });
  });

  it("déduit l'année manquante des autres fichiers du même mois", () => {
    const periods = resolveMonthlyPeriods([
      "TP_Municipales_2026_déc_personnalités_politiques.csv",
      "TP_Municipales_2026_déc_25_partis_politiques.csv",
      "TP_Municipales_2026_fév_personnalités_politiques.csv",
    ]);
    expect(periods.get("TP_Municipales_2026_déc_personnalités_politiques.csv")).toEqual({
      start: "2025-12-01",
      end: "2025-12-31",
    });
    // No sibling gives the year: no period, the file is skipped rather than guessed.
    expect(periods.get("TP_Municipales_2026_fév_personnalités_politiques.csv")).toBeNull();
  });

  it("lit les périodes des titres de campagne", () => {
    expect(parseCampaignPeriod("TP-TA_Presidentielle_2022__1er au 30 janvier 2022")).toEqual({
      start: "2022-01-01",
      end: "2022-01-30",
    });
    expect(parseCampaignPeriod("TP_Presidentielle_2022_1er janvier au 13 février 2022")).toEqual({
      start: "2022-01-01",
      end: "2022-02-13",
    });
    expect(parseCampaignPeriod("TP 28 décembre au 3 janvier 2027")).toEqual({
      start: "2026-12-28",
      end: "2027-01-03",
    });
    expect(parseCampaignPeriod("Temps de parole, notice")).toBeNull();
  });
});
