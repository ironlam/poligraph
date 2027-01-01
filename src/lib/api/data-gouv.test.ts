import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadDataGouvFile, listOrganizationDatasets } from "./data-gouv";

function streamOf(...chunks: string[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
      controller.close();
    },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("downloadDataGouvFile", () => {
  it("refuse un hôte hors de data.gouv.fr sans faire de requête", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(downloadDataGouvFile("https://www.arcom.fr/x.csv", 1000)).rejects.toThrow(
      /hors de data.gouv.fr/
    );
    await expect(downloadDataGouvFile("http://static.data.gouv.fr/x.csv", 1000)).rejects.toThrow(
      /hors de data.gouv.fr/
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuse les redirections et lit le fichier en flux", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(streamOf("a;b\n", "1;2\n")));
    vi.stubGlobal("fetch", fetchMock);
    const bytes = await downloadDataGouvFile("https://static.data.gouv.fr/x.csv", 1000);
    expect(new TextDecoder().decode(bytes)).toBe("a;b\n1;2\n");
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ redirect: "error" });
  });

  it("interrompt un fichier trop gros", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(streamOf("12345", "67890"))));
    await expect(downloadDataGouvFile("https://static.data.gouv.fr/x.csv", 8)).rejects.toThrow(
      /plus de 8 octets/
    );
  });
});

describe("listOrganizationDatasets", () => {
  it("suit la pagination de l'API", async () => {
    const dataset = (id: string) => ({
      id,
      slug: id,
      title: id,
      license: "lov2",
      organization: { id: "org" },
      resources: [],
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          data: [dataset("a")],
          next_page: "https://www.data.gouv.fr/api/1/organizations/org/datasets/?page=2",
        })
      )
      .mockResolvedValueOnce(Response.json({ data: [dataset("b")], next_page: null }));
    vi.stubGlobal("fetch", fetchMock);
    const datasets = await listOrganizationDatasets("org");
    expect(datasets.map((d) => d.id)).toEqual(["a", "b"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
