/** Names and codes of a canton (lot D). Pure, no import: read by server and client code. */

/** `2901` is in department 29, `97101` in 971. */
export function cantonDepartmentCode(code: string): string {
  return code.startsWith("97") ? code.slice(0, 3) : code.slice(0, 2);
}

/** « de Brest-1 », « d'Auray », « du Havre-1 », « des Sables-d'Olonne ». */
export function deCanton(name: string): string {
  if (/^Le /.test(name)) return `du ${name.slice(3)}`;
  if (/^Les /.test(name)) return `des ${name.slice(4)}`;
  if (/^[AEIOUYÉÈÊÂÎÔ]/i.test(name)) return `d'${name}`;
  return `de ${name}`;
}
