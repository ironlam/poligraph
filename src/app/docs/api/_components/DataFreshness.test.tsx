import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DataFreshness } from "./DataFreshness";

const html = renderToStaticMarkup(
  <DataFreshness
    report={{
      generatedAt: "2026-12-25T13:00:00.000Z",
      datasets: [
        {
          id: "votes",
          label: "Votes parlementaires",
          cadence: "Quotidienne",
          status: "on_schedule",
          lastSuccessfulSync: "2026-12-25T11:57:00.000Z",
          lastContentChange: "2026-12-19",
          latestItemDate: "2026-12-18",
          endpoints: ["/api/votes"],
        },
        {
          id: "affaires",
          label: "Affaires judiciaires",
          cadence: "Continue",
          status: "not_tracked",
          lastSuccessfulSync: null,
          lastContentChange: "2026-12-21",
          latestItemDate: null,
          endpoints: ["/api/affaires"],
        },
      ],
    }}
  />
);

describe("DataFreshness", () => {
  it("shows the pass in Paris time and the days as calendar days", () => {
    expect(html).toContain("25 décembre à 12:57");
    expect(html).toContain('<time dateTime="2026-12-19">19 décembre 2026</time>');
    expect(html).toContain("18 décembre 2026");
  });

  it("states an untracked dataset plainly and shows no item date it does not have", () => {
    const affaires = html.slice(html.indexOf("Affaires judiciaires"));
    expect(affaires).toContain("Non suivie");
    expect(affaires).toContain("Non publiée");
    expect(affaires).not.toContain("Données jusqu");
  });
});
