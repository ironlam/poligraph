import AdmZip from "adm-zip";

// Minimal XLSX reader, shared by the INSEE intercommunality files and the Sénat register of
// déports. Those workbooks hold plain strings and numbers only. A dependency-free reader of shared strings and
// inline strings is enough, and fails loudly on anything it does not recognise.

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeXml(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-z]+);/g, (match, body: string) => {
    if (body.startsWith("#x")) return String.fromCodePoint(Number.parseInt(body.slice(2), 16));
    if (body.startsWith("#")) return String.fromCodePoint(Number.parseInt(body.slice(1), 10));
    return ENTITIES[body] ?? match;
  });
}

/** Concatenated `<t>` runs of a fragment (rich text splits a string into several runs). */
function textRuns(fragment: string): string {
  let out = "";
  for (const m of fragment.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) out += m[1];
  return decodeXml(out);
}

function columnIndex(ref: string): number {
  const letters = /^[A-Z]+/.exec(ref)?.[0];
  if (!letters) throw new Error(`Référence de cellule illisible : ${ref}`);
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function entryText(zip: AdmZip, name: string): string | null {
  const entry = zip.getEntry(name);
  return entry ? entry.getData().toString("utf8") : null;
}

/**
 * Rows of the named sheet, as strings; empty cells are "". Without a name, the first sheet of the
 * workbook: a register whose sheet is renamed each year ("2020-2026") is still read.
 * Dates come back as Excel serial days unless the cell holds text.
 */
export function readXlsxSheet(xlsx: Buffer, sheetName?: string): string[][] {
  const zip = new AdmZip(xlsx);
  const workbook = entryText(zip, "xl/workbook.xml");
  const rels = entryText(zip, "xl/_rels/workbook.xml.rels");
  if (!workbook || !rels) throw new Error("Classeur XLSX invalide : workbook.xml absent");

  const sheet = [...workbook.matchAll(/<sheet\s[^>]*>/g)]
    .map((m) => m[0])
    .find(
      (tag) =>
        sheetName === undefined || decodeXml(/\sname="([^"]*)"/.exec(tag)?.[1] ?? "") === sheetName
    );
  const rid = sheet && /\sr:id="([^"]*)"/.exec(sheet)?.[1];
  if (!rid) throw new Error(`Feuille « ${sheetName ?? "1"} » absente du classeur`);
  const relTag = [...rels.matchAll(/<Relationship\s[^>]*>/g)]
    .map((m) => m[0])
    .find((tag) => tag.includes(`Id="${rid}"`));
  const target = relTag && /\sTarget="([^"]*)"/.exec(relTag)?.[1];
  if (!target) throw new Error(`Relation ${rid} introuvable`);
  const path = target.startsWith("/") ? target.slice(1) : `xl/${target}`;

  const shared: string[] = [];
  const sst = entryText(zip, "xl/sharedStrings.xml");
  if (sst) for (const m of sst.matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(textRuns(m[1]!));

  const xml = entryText(zip, path);
  if (!xml) throw new Error(`Feuille ${path} absente de l'archive`);

  const rows: string[][] = [];
  for (const rowMatch of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    for (const cell of rowMatch[1]!.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cell[1]!;
      const body = cell[2] ?? "";
      const ref = /\sr="([A-Z]+[0-9]+)"/.exec(attrs)?.[1];
      if (!ref) continue;
      const type = /\st="([^"]*)"/.exec(attrs)?.[1];
      const raw = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let value = "";
      if (type === "inlineStr") value = textRuns(body);
      else if (raw === undefined) value = "";
      else if (type === "s") {
        const s = shared[Number.parseInt(raw, 10)];
        if (s === undefined) throw new Error(`Chaîne partagée ${raw} introuvable`);
        value = s;
      } else value = decodeXml(raw);
      const index = columnIndex(ref);
      while (row.length < index) row.push("");
      row[index] = value;
    }
    rows.push(row);
  }
  return rows;
}
