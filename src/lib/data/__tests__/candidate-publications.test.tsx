import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/elections/presidentielle-2027" }));

import { CANDIDATS_BLUESKY, compteBluesky } from "@/config/candidats-bluesky";
import {
  PUBLICATIONS_AFFICHEES,
  getPublicationsCandidat,
  publicationsDuFil,
} from "@/lib/data/candidate-publications";
import { CandidatePublications } from "@/app/elections/presidentielle-2027/candidats/[slug]/_components/CandidatePublications";

const SLUG = "jean-luc-melenchon";
const DID = CANDIDATS_BLUESKY[SLUG]!.did;

const item = (cle: string, over: Record<string, unknown> = {}, record = {}) => ({
  post: {
    uri: `at://${DID}/app.bsky.feed.post/${cle}`,
    indexedAt: "2026-12-02T18:04:11.000Z",
    author: { did: DID },
    record: { text: `Texte ${cle}`, ...record },
    ...over,
  },
});

describe("registre des comptes Bluesky", () => {
  it("ne porte que des identifiants permanents et des noms de compte", () => {
    for (const compte of Object.values(CANDIDATS_BLUESKY)) {
      expect(compte.did).toMatch(/^did:plc:[a-z2-7]{24}$/);
      expect(compte.handle).toMatch(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/);
    }
  });

  it("ne rend rien pour une fiche hors registre, propriétés héritées comprises", () => {
    expect(compteBluesky("constructor")).toBeNull();
    expect(compteBluesky("camille-riviere")).toBeNull();
  });
});

describe("publicationsDuFil", () => {
  it("garde les publications écrites du compte, dans l'ordre du réseau", () => {
    const fil = [
      { ...item("aaa"), reason: { $type: "app.bsky.feed.defs#reasonRepost" } },
      item("bbb", {}, { text: "  " }),
      item("ccc", {}, { reply: { parent: {} } }),
      item("ddd", { author: { did: "did:plc:autre" } }),
      { post: { ...item("eee").post, uri: "at://did:plc:autre/app.bsky.feed.post/eee" } },
      { post: "illisible" },
      item("fff", { embed: { $type: "app.bsky.embed.video#view" } }),
      item("ggg", { embed: { $type: "app.bsky.embed.images#view" } }),
      item("hhh", { embed: { $type: "app.bsky.embed.external#view" } }),
      item("iii"),
    ];
    const publications = publicationsDuFil(fil, DID);
    expect(publications.map((p) => p.id)).toEqual(["fff", "ggg", "hhh"]);
    expect(publications).toHaveLength(PUBLICATIONS_AFFICHEES);
    expect(publications.map((p) => p.media)).toEqual(["VIDEO", "IMAGE", null]);
    expect(publications[0]).toMatchObject({
      texte: "Texte fff",
      url: `https://bsky.app/profile/${DID}/post/fff`,
    });
  });

  it("date une publication du plus ancien de sa date déclarée et de son indexation", () => {
    const dates = publicationsDuFil(
      [
        item("aaa", {}, { createdAt: "2026-11-20T09:00:00.000Z" }),
        item("bbb", {}, { createdAt: "2027-03-01T09:00:00.000Z" }),
        item("ccc", {}, { createdAt: "pas une date" }),
      ],
      DID
    ).map((p) => p.date);
    expect(dates).toEqual([
      "2026-11-20T09:00:00.000Z",
      "2026-12-02T18:04:11.000Z",
      "2026-12-02T18:04:11.000Z",
    ]);
  });
});

describe("getPublicationsCandidat", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    fetchMock.mockReset();
  });

  it("n'appelle pas le réseau pour une fiche hors registre", async () => {
    expect(await getPublicationsCandidat("camille-riviere")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lit l'hôte public, par l'identifiant permanent du registre", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ feed: [item("aaa")] })));
    const bloc = await getPublicationsCandidat(SLUG);
    expect(bloc).toMatchObject({
      handle: "jlmelenchon.bsky.social",
      profilUrl: `https://bsky.app/profile/${DID}`,
    });
    expect(bloc!.publications).toHaveLength(1);
    const url = new URL(String(fetchMock.mock.calls[0]![0]));
    expect(url.origin + url.pathname).toBe(
      "https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed"
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      actor: DID,
      limit: "100",
      filter: "posts_no_replies",
    });
  });

  it("ne rend aucun bloc quand le réseau échoue, répond mal ou n'a rien d'écrit", async () => {
    fetchMock.mockRejectedValueOnce(new Error("timeout"));
    expect(await getPublicationsCandidat(SLUG)).toBeNull();
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 429 }));
    expect(await getPublicationsCandidat(SLUG)).toBeNull();
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ erreur: true })));
    expect(await getPublicationsCandidat(SLUG)).toBeNull();
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ feed: [] })));
    expect(await getPublicationsCandidat(SLUG)).toBeNull();
  });
});

describe("CandidatePublications", () => {
  it("annonce des publications non vérifiées, hors extraits de recherche, avec leur origine", () => {
    const [publication] = publicationsDuFil(
      [
        item(
          "fff",
          { embed: { $type: "app.bsky.embed.video#view" } },
          { text: "Ligne 1\nLigne 2" }
        ),
      ],
      DID
    );
    const { container } = render(
      <CandidatePublications
        auteur={{ nom: "Jean-Luc Mélenchon", photoUrl: null, blobPhotoUrl: null }}
        publications={{
          handle: "jlmelenchon.bsky.social",
          profilUrl: `https://bsky.app/profile/${DID}`,
          publications: [publication!],
        }}
      />
    );
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "Publications du candidat, non vérifiées par Poligraph",
      })
    ).toBeInTheDocument();
    expect(container.querySelector("section")).toHaveAttribute("data-nosnippet");
    expect(container.querySelector("blockquote")).toHaveTextContent("Ligne 1 Ligne 2");
    expect(container.querySelector("time")).toHaveAttribute("datetime", publication!.date);
    expect(screen.getByText("Avec une vidéo")).toBeInTheDocument();
    expect(screen.getByText("@jlmelenchon.bsky.social")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Voir le compte sur Bluesky/ })).toHaveAttribute(
      "href",
      `https://bsky.app/profile/${DID}`
    );
    const lien = screen.getByRole("link", { name: /Lire sur Bluesky/ });
    expect(lien).toHaveAttribute("href", publication!.url);
    expect(lien).toHaveAttribute("rel", "noopener noreferrer nofollow");
    expect(container.querySelector('video, iframe, img[src*="bsky"]')).toBeNull();
  });
});
