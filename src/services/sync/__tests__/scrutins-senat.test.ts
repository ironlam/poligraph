import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} }));

import {
  availableSenateSessions,
  currentSenateSession,
  sessionToLegislature,
  getNextSenateCursor,
  parseScrutinMetadata,
  shouldSaveSenateCursor,
  shouldRewriteSenateVotes,
} from "@/services/sync/scrutins-senat";

describe("import des scrutins publics du Sénat", () => {
  it("garde le curseur derrière un scrutin rejeté au milieu d'une liste descendante", () => {
    expect(
      getNextSenateCursor(100, [
        { number: 105, outcome: "PROCESSED" },
        { number: 104, outcome: "RETRY" },
        { number: 103, outcome: "PROCESSED" },
        { number: 102, outcome: "PROCESSED" },
        { number: 101, outcome: "PROCESSED" },
      ])
    ).toBe(103);
  });

  it("avance au plus grand scrutin quand aucun numéro ne doit être retenté", () => {
    expect(
      getNextSenateCursor(100, [
        { number: 103, outcome: "PROCESSED" },
        { number: 102, outcome: "PROCESSED" },
        { number: 101, outcome: "PROCESSED" },
      ])
    ).toBe(103);
  });

  it("conserve le curseur courant si le prochain scrutin doit être retenté", () => {
    expect(
      getNextSenateCursor(100, [
        { number: 103, outcome: "PROCESSED" },
        { number: 102, outcome: "PROCESSED" },
        { number: 101, outcome: "RETRY" },
      ])
    ).toBe(100);
  });

  it("réinitialise un ancien curseur quand un import forcé échoue dès le numéro 1", () => {
    const nextCursor = getNextSenateCursor(0, [{ number: 1, outcome: "RETRY" }]);

    expect(nextCursor).toBe(0);
    expect(shouldSaveSenateCursor(false, true, 0, nextCursor)).toBe(true);
  });

  it("refuse de réécrire les votes quand aucune identité de sénateur n'est résolue", () => {
    expect(shouldRewriteSenateVotes(0)).toBe(false);
    expect(shouldRewriteSenateVotes(1)).toBe(true);
  });

  it("extrait le total de contrôle officiel sans supposer 348 sièges", () => {
    const html = `
      <p class="page-lead">Projet de loi de test</p>
      <p>Séance du 10 octobre 2024</p>
      <strong>331</strong> votants
      <strong>267</strong> suffrages exprimés
      <strong>34</strong> pour
      <strong>233</strong> contre
      Abstention : 64
      N'ont pas pris part au vote : 16
      Le Sénat a adopté
    `;

    expect(parseScrutinMetadata(html, 2024, "1")).toMatchObject({
      votesFor: 34,
      votesAgainst: 233,
      votesAbstain: 64,
      officialVoters: 331,
      officialNonVoters: 16,
      result: "ADOPTED",
      sourceUrl: "https://www.senat.fr/scrutin-public/2024/scr2024-1.html",
    });
  });

  it("laisse les totaux de contrôle absents non démontrés", () => {
    expect(parseScrutinMetadata("<h1>Scrutin n°2</h1>", 2024, "2")).toMatchObject({
      officialVoters: null,
      officialNonVoters: null,
    });
  });
});

describe("sessions du Sénat", () => {
  it("bascule sur la nouvelle session au 1er octobre", () => {
    expect(currentSenateSession(new Date("2026-09-30T12:00:00Z"))).toBe(2025);
    expect(currentSenateSession(new Date("2026-10-01T12:00:00Z"))).toBe(2026);
    expect(currentSenateSession(new Date("2027-01-15T12:00:00Z"))).toBe(2026);
  });

  it("liste toutes les sessions de la session en cours jusqu'à 2006, sans trou", () => {
    const sessions = availableSenateSessions(new Date("2026-11-07T12:00:00Z"));
    expect(sessions[0]).toBe(2026);
    expect(sessions.at(-1)).toBe(2006);
    expect(sessions).toHaveLength(21);
  });

  it("rattache les sessions après le renouvellement de 2026 à la série 2026", () => {
    expect(sessionToLegislature(2025)).toBe(2023);
    expect(sessionToLegislature(2026)).toBe(2026);
  });

  it("lit le dossier du Sénat sur la page du scrutin et décode les guillemets du titre", () => {
    const html = `
      <p class="page-lead">sur les cr&eacute;dits de la mission &laquo; Justice &raquo; du projet de loi de finances pour 2027</p>
      <p>Séance du 4 décembre 2026</p>
      <h3 class="h6">SUR LE TEXTE</h3>
      <ul><li><a href="/dossier-legislatif/pjlf2027.html">Le dossier l&eacute;gislatif</a></li></ul>
    `;

    expect(parseScrutinMetadata(html, 2026, "225")).toMatchObject({
      title: "sur les crédits de la mission « Justice » du projet de loi de finances pour 2027",
      senatDossierKey: "pjlf2027",
    });
  });

  it("ne rattache rien quand la page ne nomme aucun dossier", () => {
    expect(parseScrutinMetadata("<h1>Scrutin n°2</h1>", 2024, "2")?.senatDossierKey).toBeNull();
  });
});
