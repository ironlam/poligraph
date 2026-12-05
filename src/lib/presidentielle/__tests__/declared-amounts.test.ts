import { describe, expect, it } from "vitest";
import {
  citesEuroAmount,
  EURO_AMOUNT_PREFILTER_TERMS,
  formatEuroAmount,
  detectAmountPeriod,
  parseEuroAmount,
  splitEuroAmounts,
} from "../declared-amounts";

function amounts(text: string): string[] {
  return splitEuroAmounts(text)
    .filter((segment) => segment.isAmount)
    .map((segment) => segment.text);
}

describe("montants en euros cités par une mesure", () => {
  it.each([
    ["Porter le SMIC mensuel à 1 700 euros net.", ["1 700 euros"]],
    ["Investir 12 milliards d'euros par an dans le logement.", ["12 milliards d'euros"]],
    ["Dégager 4,5 milliards d’euros d'économies.", ["4,5 milliards d’euros"]],
    ["Doter le fonds de 500 M€ et de 2 Md€.", ["500 M€", "2 Md€"]],
    ["Exonérer les héritages inférieurs à 150 000 €.", ["150 000 €"]],
    ["Jusqu'à un million d'euros d'amende.", ["un million d'euros"]],
    ["Vendre le terrain pour un euro symbolique.", ["un euro"]],
    ["Lui allouer le milliard d’euros de budget nécessaire.", ["le milliard d’euros"]],
    ["Baisser la taxe de 13 centimes par litre.", ["13 centimes"]],
    ["Un chèque de 500 euros puis de 200 euros.", ["500 euros", "200 euros"]],
    ["Verser quatre-vingt-dix euros par mois.", ["quatre-vingt-dix euros"]],
  ])("reconnaît le montant dans « %s »", (text, expected) => {
    expect(amounts(text)).toEqual(expected);
    expect(citesEuroAmount(text)).toBe(true);
  });

  it.each([
    "Sortir la France de l'euro.",
    "Refuser l'euro numérique.",
    "Publier à l'euro près toutes les dépenses.",
    "Mesurer l'efficacité carbone de chaque euro dépensé.",
    "Un fonds doté de plusieurs milliards d'euros.",
    "Un prix d'une cinquantaine d'euros le MWh.",
    "47 % en moyenne dans la zone euro.",
    "Porter le budget de la défense à 3 % du PIB.",
    "Recruter 10 000 policiers d'ici 2030.",
    "Soutenir les 500 eurodéputés.",
  ])("ne retient pas « %s »", (text) => {
    expect(citesEuroAmount(text)).toBe(false);
    expect(splitEuroAmounts(text)).toEqual([{ text, isAmount: false }]);
  });

  it("ne soude pas une année au montant qui la suit", () => {
    expect(amounts("En 2027, 500 euros par foyer.")).toEqual(["500 euros"]);
  });

  it("rend le texte relu à l'identique", () => {
    const text = "Investir 50 millions d'euros par an, soit 250 millions d'euros en cinq ans.";
    expect(
      splitEuroAmounts(text)
        .map((segment) => segment.text)
        .join("")
    ).toBe(text);
  });

  it("donne la même réponse à chaque appel sur le même texte", () => {
    const text = "Un chèque de 500 euros.";
    expect([citesEuroAmount(text), citesEuroAmount(text), citesEuroAmount(text)]).toEqual([
      true,
      true,
      true,
    ]);
  });

  it("couvre par son préfiltre tout texte que la règle retient", () => {
    const accepted = [
      "1 700 euros",
      "500 M€",
      "13 centimes",
      "le milliard d’euros",
      "UN MILLION D'EUROS",
    ];
    for (const text of accepted) {
      expect(citesEuroAmount(text)).toBe(true);
      expect(
        EURO_AMOUNT_PREFILTER_TERMS.some((term) => text.toLowerCase().includes(term.toLowerCase()))
      ).toBe(true);
    }
  });

  it.each([
    ["12 milliards d'euros", 12_000_000_000],
    ["4,5 milliards d’euros", 4_500_000_000],
    ["500 M€", 500_000_000],
    ["2 Md€", 2_000_000_000],
    ["150 000 €", 150_000],
    ["1.700 euros", 1_700],
    ["0,5 milliard d’euros", 500_000_000],
    // A multiplier is read as a whole word, whatever its case.
    ["5 MILLIERS D’EUROS", 5_000],
    ["5 Mille euros", 5_000],
    ["3 MILLIONS D’EUROS", 3_000_000],
    ["2 MILLIARDS D’EUROS", 2_000_000_000],
    ["un million d'euros", 1_000_000],
    ["le milliard d’euros", 1_000_000_000],
    ["50 millions d'euros", 50_000_000],
    // Numbers in letters, as programmes often write unit amounts.
    ["trois mille euros", 3_000],
    ["quatre-vingt-dix euros", 90],
    ["deux cents euros", 200],
    ["vingt et un euros", 21],
    ["deux cent mille euros", 200_000],
    ["mille euros", 1_000],
    ["trois millions d'euros", 3_000_000],
  ])("lit la valeur de « %s »", (amount, expected) => {
    expect(parseEuroAmount(amount)).toBe(expected);
  });

  it.each(["13 centimes", "des euros", ""])("ne devine pas la valeur de « %s »", (amount) => {
    expect(parseEuroAmount(amount)).toBeNull();
  });

  it.each([
    ["Investir 12 milliards d'euros par an dans le rail.", "PAR_AN"],
    ["Une économie annuelle de 3 milliards d'euros.", "PAR_AN"],
    ["Investir 100 milliards d'euros sur cinq ans.", "CUMULE"],
    ["Mobiliser 200 milliards d'euros sur le quinquennat.", "CUMULE"],
    ["Créer une avance jeunesse de trois mille euros.", "NON_PRECISEE"],
    ["Sur cinq ans, investir 100 milliards d'euros.", "CUMULE"],
    [
      "Ramener la contribution nette annuelle de la France au budget de l'Union européenne à 5 milliards d'euros.",
      "PAR_AN",
    ],
    // Both stated for the same amount: the page does not choose for the candidate.
    ["Investir 10 milliards d'euros par an sur cinq ans.", "NON_PRECISEE"],
    // The duration belongs to something else than the amount.
    [
      "Investir 10 milliards d'euros dans le rail et publier chaque année un rapport.",
      "NON_PRECISEE",
    ],
    ["Investir 10 milliards d'euros. Un bilan annuel sera publié.", "NON_PRECISEE"],
    // An age range is not a duration.
    ["Verser 500 euros aux jeunes de dix-huit à vingt-quatre ans.", "NON_PRECISEE"],
  ])("lit la durée écrite dans « %s »", (text, expected) => {
    expect(detectAmountPeriod(text)).toBe(expected);
  });

  it("lit la durée du montant désigné quand le texte en cite plusieurs", () => {
    const text =
      "Investir 10 milliards d'euros par an, financés par 50 milliards d'euros sur cinq ans.";
    expect(detectAmountPeriod(text, 0)).toBe("PAR_AN");
    expect(detectAmountPeriod(text, 1)).toBe("CUMULE");
    expect(detectAmountPeriod(text)).toBe("NON_PRECISEE");
  });

  it("lit chaque montant que la règle isole", () => {
    const text = "Doter le fonds de 500 M€, puis de 2 Md€ et de 150 000 euros.";
    expect(
      splitEuroAmounts(text)
        .filter((segment) => segment.isAmount)
        .map((segment) => parseEuroAmount(segment.text))
    ).toEqual([500_000_000, 2_000_000_000, 150_000]);
  });

  it.each([
    [12_000_000_000, "12 Md€"],
    [4_500_000_000, "4,5 Md€"],
    [550_000_000, "550 M€"],
    [150_000, "150\u202f000 €"],
  ])("écrit %d sous la forme courte", (euros, expected) => {
    expect(formatEuroAmount(euros)).toBe(expected);
  });
});
