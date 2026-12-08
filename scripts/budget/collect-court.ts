import { readFile, writeFile, rename } from "node:fs/promises";
import { createHash } from "node:crypto";
import {
  CcomptesHttpError,
  CCOMPTES_ORIGIN,
  fetchFluxCour,
  fetchFluxJuridiction,
  fetchIndexArrets,
  fetchPagePublication,
} from "../../src/lib/api/ccomptes";
import { JURIDICTIONS_FINANCIERES } from "../../src/config/juridictions-financieres";
import {
  courtNotice,
  registerSchema,
  type CourtNotice,
  type CourtRegister,
} from "../../src/lib/budget/court-register";
import evidence from "./court-evidence.json";
import { hasNextIndexPage, indexLinks, readPublication } from "./court-publication";

async function retry<T>(request: () => Promise<T>): Promise<T> {
  for (let n = 0; ; n++) {
    try {
      return await request();
    } catch (e) {
      if (
        n === 2 ||
        (e instanceof CcomptesHttpError && ![429, 500, 502, 503, 504].includes(e.status))
      )
        throw e;
      await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** n));
    }
  }
}

async function main() {
  const target = process.argv[2];
  const reviewFile = process.argv[3];
  if (!target || !reviewFile)
    throw new Error("Indiquer le registre JSON et le chemin du rapport Markdown.");
  const old = new Map<string, CourtNotice>();
  const pending = new Set<string>();
  let archive: CourtRegister["archive"];
  try {
    const json = JSON.parse(await readFile(target, "utf8"));
    const last = registerSchema.parse(json);
    archive = last.archive;
    for (const r of last.notices) old.set(r.url, r);
    for (const url of last.pending) pending.add(url);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  const today = new Date().toISOString().slice(0, 10);
  const urls = new Set(
    [
      "ministere-de-linterieur-projet-scribe",
      "departement-de-la-somme-les-frais-de-mission-des-elus",
      "ville-de-nancy-le-financement-et-le-suivi-des-maisons-des-jeunes-et-de-la-culture-mjc",
    ].map((slug) => CCOMPTES_ORIGIN + "/fr/publications/" + slug)
  );
  for (const entry of evidence) urls.add(entry.url);
  const general = await retry(() => fetchFluxCour(true));
  for (const entry of general.publications) urls.add(entry.url);
  const unavailableFeeds: number[] = [];
  for (const id of [98, ...JURIDICTIONS_FINANCIERES.map((j) => j.id)]) {
    try {
      const feed = await retry(() => (id === 98 ? fetchFluxCour() : fetchFluxJuridiction(id)));
      for (const entry of feed.publications) urls.add(entry.url);
    } catch (e) {
      unavailableFeeds.push(id);
      console.warn("Flux", id, String(e));
    }
  }
  if (unavailableFeeds.length > 5) throw new Error("Plus de cinq flux indisponibles");
  for (let page = 0; page < 3; page++) {
    const found = indexLinks(await retry(() => fetchIndexArrets(page)));
    if (!found.length) throw new Error("Index des arrêts vide ou illisible");
    for (const url of found) urls.add(url);
  }
  if (archive?.checked !== today) {
    const page = archive?.nextPage ?? 3;
    const html = await retry(() => fetchIndexArrets(page));
    const links = indexLinks(html);
    if (!links.length) throw new Error("Page d’archives des arrêts illisible");
    for (const url of links) urls.add(url);
    archive = { checked: today, nextPage: hasNextIndexPage(html) ? page + 1 : 3 };
  }
  // Recheck older notices by age, spreading the archive across a fortnight.
  const day = Math.floor(Date.parse(today) / 86400000);
  for (const [url, r] of old)
    if (
      day - Math.floor(Date.parse(r.checked) / 86400000) >= 14 ||
      createHash("sha256").update(url).digest().readUInt16BE() % 14 === day % 14
    )
      urls.add(url);
  for (const url of pending) urls.add(url);
  pending.clear();
  const queue = [...urls].sort();
  for (let i = 0; i < queue.length; i += 4) {
    await Promise.all(
      queue.slice(i, i + 4).map(async (url) => {
        try {
          const { notice, review: needsReview } = readPublication(
            await retry(() => fetchPagePublication(url, { maxBytes: 3_000_000 })),
            url,
            today
          );
          const reviewed = evidence.find((e) => e.url === url);
          let verified = false;
          if (reviewed && notice.kind === "Arrêt" && notice.documents.includes(reviewed.document)) {
            const pdf = await retry(async () => {
              const r = await fetch(reviewed.document, {
                redirect: "error",
                signal: AbortSignal.timeout(20000),
              });
              if (r.status === 404 || r.status === 410) return null;
              if (!r.ok) throw new Error("Document indisponible : " + r.status);
              return new Uint8Array(await r.arrayBuffer());
            });
            verified =
              pdf !== null && createHash("sha256").update(pdf).digest("hex") === reviewed.sha256;
            if (verified) {
              notice.services = reviewed.services;
              notice.findings = courtNotice.shape.findings.parse(
                reviewed.items.map((item) => ({
                  ...item,
                  evidence: reviewed.document + "#page=" + item.page,
                }))
              );
            }
          }
          notice.needsReview = Boolean((needsReview || reviewed) && !verified);
          old.set(url, notice);
        } catch (e) {
          if (e instanceof CcomptesHttpError && [404, 410].includes(e.status)) {
            old.delete(url);
            return;
          }
          pending.add(url);
          console.warn(url, String(e));
        }
      })
    );
  }
  const notices = [...old.values()].sort(
    (a, b) => b.date.localeCompare(a.date) || a.url.localeCompare(b.url)
  );
  if (pending.size > queue.length / 2)
    throw new Error("Trop de publications indisponibles, édition précédente conservée");
  const result = registerSchema.parse({
    asOf: today,
    archive,
    notices,
    unavailableFeeds,
    pending: [...pending].sort(),
  });
  const review = notices.filter((r) => r.needsReview);
  await writeFile(
    reviewFile,
    [
      `# Veille des juridictions financières du ${today}`,
      "",
      `${urls.size} adresses à contrôler · ${notices.length} publications conservées.`,
      "",
      "## Publications à relire",
      "",
      "Une mention de préjudice ou d’indu dans le texte motive une lecture de la décision, de son issue et de son périmètre. Aucun montant ni nom n’est déduit de cette mention.",
      "",
      ...review.map((r) => `- ${r.date} · [${r.title.replace(/[\[\]]/g, "")}](${r.url})`),
      "",
      "## À vérifier de nouveau",
      "",
      ...(pending.size
        ? [...pending].sort().map((url) => "- " + url)
        : ["Toutes les fiches du jour ont été vérifiées."]),
      "",
    ].join("\n")
  );
  await writeFile(target + ".tmp", JSON.stringify(result, null, 2) + "\n");
  await rename(target + ".tmp", target);
  console.log(`${notices.length} publications ; ${review.length} à relire.`);
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
