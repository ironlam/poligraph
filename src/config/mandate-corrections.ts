/** Government functions and party leaderships carry their own evidence and succession rules. */
export const DEDICATED_MANDATE_TYPES: readonly string[] = [
  "PREMIER_MINISTRE",
  "MINISTRE",
  "MINISTRE_DELEGUE",
  "SECRETAIRE_ETAT",
  "PRESIDENT_PARTI",
];

export function supportsMandateCorrection(type: string): boolean {
  return !DEDICATED_MANDATE_TYPES.includes(type);
}
