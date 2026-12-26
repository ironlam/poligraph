/**
 * Streams the rows of one CSV file stored in a zip archive. Never loads the file whole: the
 * producers' files reach 650 MB (INSEE detailed tables) to 1.3 GB (water quality) once unzipped,
 * past what one string can hold.
 */
import type { Readable } from "node:stream";
import { parse } from "csv-parse";
import yauzl from "yauzl";

export async function* zipCsvRows(
  zipPath: string,
  name: string,
  opts: { delimiter?: string } = {}
): AsyncGenerator<Record<string, string>> {
  const zip = await new Promise<yauzl.ZipFile>((resolve, reject) =>
    yauzl.open(zipPath, { lazyEntries: true }, (e, z) => (e || !z ? reject(e) : resolve(z)))
  );
  try {
    const stream = await new Promise<Readable>((resolve, reject) => {
      zip.on("entry", (entry: yauzl.Entry) => {
        if (entry.fileName !== name) return zip.readEntry();
        zip.openReadStream(entry, (e, s) => (e || !s ? reject(e) : resolve(s)));
      });
      zip.on("end", () => reject(new Error(`Fichier absent de l'archive : ${name}`)));
      zip.readEntry();
    });
    const parser = stream.pipe(
      parse({
        columns: true,
        relax_quotes: true,
        skip_empty_lines: true,
        bom: true,
        delimiter: opts.delimiter ?? ",",
      })
    );
    for await (const row of parser) yield row as Record<string, string>;
  } finally {
    zip.close();
  }
}
