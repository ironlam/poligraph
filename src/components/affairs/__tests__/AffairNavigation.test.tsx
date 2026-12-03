import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import type { ComponentProps } from "react";

const route = vi.hoisted(() => ({ pathname: "/affaires/test", query: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => route.pathname,
  useSearchParams: () => new URLSearchParams(route.query),
  useRouter: () => ({ back: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ prefetch: _prefetch, ...props }: ComponentProps<"a"> & { prefetch?: boolean }) => (
    <a
      {...props}
      onClick={(event) => {
        props.onClick?.(event);
        event.preventDefault();
      }}
    />
  ),
}));

import { AffairNavigationLink } from "../AffairNavigationLink";
import { AffairReturnLink } from "../AffairReturnLink";
import { AffairNeighborBar } from "../AffairNeighborBar";
import { saveAffairNavigation } from "@/lib/affairs/navigation-context";

beforeEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, "");
  route.pathname = "/affaires/test";
  route.query = "";
  vi.restoreAllMocks();
});

describe("clean affair navigation", () => {
  it("server-renders a clean anchor and hydrates return context after a normal click", () => {
    const link = (
      <AffairNavigationLink href="/affaires/test" context={{ retour: "parti=test", rn: "12" }}>
        Ouvrir la fiche
      </AffairNavigationLink>
    );
    expect(renderToString(link)).toContain('href="/affaires/test"');
    const { unmount } = render(link);
    fireEvent.click(screen.getByRole("link"));
    unmount();
    render(<AffairReturnLink />);
    expect(screen.getByRole("link", { name: "Retour aux 12 résultats" })).toHaveAttribute(
      "href",
      "/affaires?parti=test"
    );
  });
  it("uses the generic return on direct visits and when storage is denied", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    render(<AffairReturnLink />);
    expect(screen.getByRole("link", { name: "Retour aux affaires" })).toHaveAttribute(
      "href",
      "/affaires"
    );
  });
  it("reads already-shared query parameters", () => {
    route.query = "retour=parti%3Dtest&rn=3";
    render(<AffairReturnLink />);
    expect(screen.getByRole("link", { name: "Retour aux 3 résultats" })).toHaveAttribute(
      "href",
      "/affaires?parti=test"
    );
  });
  it("keeps neighbor hrefs clean and carries context to the next fiche", async () => {
    saveAffairNavigation(route.pathname, { retour: "parti=test", rn: "12" });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        prev: null,
        next: { slug: "suivante", title: "Fiche suivante" },
        position: 1,
        total: 12,
      }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const { unmount } = render(<AffairNeighborBar slug="test" politicianSlug="personne" />);
    await waitFor(() =>
      expect(screen.getAllByRole("link", { name: /Affaire suivante/ })).toHaveLength(2)
    );
    const next = screen.getAllByRole("link", { name: /Affaire suivante/ })[0]!;
    expect(next).toHaveAttribute("href", "/affaires/suivante");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/affaires/neighbors?parti=test&slug=test",
      expect.anything()
    );
    fireEvent.click(next);
    unmount();
    // Next pushes a new history entry on a soft navigation.
    window.history.pushState({}, "");
    route.pathname = "/affaires/suivante";
    render(<AffairReturnLink />);
    expect(screen.getByRole("link", { name: "Retour aux 12 résultats" })).toHaveAttribute(
      "href",
      "/affaires?parti=test"
    );
    vi.unstubAllGlobals();
  });
});
