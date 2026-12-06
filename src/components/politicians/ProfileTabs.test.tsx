import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot } from "react-dom/client";
import { PROFILE_TAB_CHANGE_EVENT } from "./profile-tabs-anchor";
import { ProfileTabs } from "./ProfileTabs";

// Radix Tabs activates triggers on mousedown (left primary button), not click.
function clickTab(name: RegExp) {
  fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
}

// jsdom doesn't ship ResizeObserver; Radix's TabsList uses it via `tabs.tsx`.
if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

// Override the global mock so we can assert no RSC navigation is triggered.
const routerReplace = vi.fn();
const routerPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: routerPush,
    replace: routerReplace,
    prefetch: vi.fn(),
    back: vi.fn(),
  }),
  useSearchParams: () => {
    throw new Error("Les onglets doivent rester pré-rendables");
  },
  usePathname: () => "/politiques/eric-coquerel",
}));

function renderTabs(initialSearch: string, opts: { patrimoine?: ReactNode } = {}) {
  const patrimoine =
    "patrimoine" in opts ? (
      opts.patrimoine
    ) : (
      <div data-testid="content-patrimoine">patrimoine-content</div>
    );
  window.history.replaceState(null, "", `/politiques/eric-coquerel?${initialSearch}`);
  return render(
    <ProfileTabs
      profileContent={<div data-testid="content-profil">profil-content</div>}
      careerContent={<div data-testid="content-carriere">carriere-content</div>}
      votesContent={<div data-testid="content-votes">votes-content</div>}
      patrimoineContent={patrimoine}
      factchecksContent={<div data-testid="content-factchecks">factchecks-content</div>}
      affairsContent={<div data-testid="content-affaires">affaires-content</div>}
    />
  );
}

describe("ProfileTabs", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/politiques/eric-coquerel");
    routerReplace.mockClear();
    routerPush.mockClear();
  });

  it("uses the URL ?tab=... to select the initial active tab", () => {
    renderTabs("tab=factchecks");
    expect(screen.getByRole("tab", { name: /fact-checks/i })).toHaveAttribute(
      "aria-selected",
      "true"
    );
  });

  it("switches tabs instantly without triggering an RSC navigation", () => {
    renderTabs("tab=factchecks");

    expect(screen.getByRole("tab", { name: /fact-checks/i })).toHaveAttribute(
      "aria-selected",
      "true"
    );

    clickTab(/affaires/i);

    expect(screen.getByRole("tab", { name: /affaires/i })).toHaveAttribute("aria-selected", "true");

    // The URL is updated via window.history (no RSC roundtrip).
    expect(window.location.search).toBe("?tab=affaires");

    // router.replace/push must NOT be called: that would re-fetch the entire
    // RSC payload (~170 KB on the politician profile) and make tab switching
    // feel "stuck" on slow networks (cf. fix on 2026-05-17).
    expect(routerReplace).not.toHaveBeenCalled();
    expect(routerPush).not.toHaveBeenCalled();
  });

  it("removes ?tab= from the URL when switching back to the default tab", () => {
    renderTabs("tab=affaires");

    clickTab(/profil/i);

    expect(window.location.search).toBe("");
    expect(routerReplace).not.toHaveBeenCalled();
  });

  it("selects the patrimoine tab from ?tab=patrimoine when available", () => {
    renderTabs("tab=patrimoine");
    expect(screen.getByRole("tab", { name: /patrimoine/i })).toHaveAttribute(
      "aria-selected",
      "true"
    );
  });

  it("falls back to Profil and clears the query when patrimoine is unavailable", () => {
    renderTabs("tab=patrimoine", { patrimoine: null });
    expect(screen.getByRole("tab", { name: /profil/i })).toHaveAttribute("aria-selected", "true");
    expect(window.location.search).toBe("");
    expect(routerReplace).not.toHaveBeenCalled();
  });
});

describe("pré-rendu et hydratation des onglets", () => {
  const content = (
    <ProfileTabs
      profileContent={<p>Biographie témoin</p>}
      careerContent={<p>Mandat de maire témoin</p>}
      affairsContent={<p>Affaire judiciaire témoin</p>}
      factchecksContent={<p>Vérification témoin</p>}
      patrimoineContent={<p>Déclaration témoin</p>}
      votesContent={<p>Vote témoin</p>}
      votesHref="/politiques/temoin/votes"
    />
  );

  it("sert les textes dans le HTML, masque les panneaux inactifs et hydrate ?tab=affaires sans divergence", async () => {
    window.history.replaceState(null, "", "/politiques/temoin?tab=affaires");
    const container = document.createElement("div");
    container.innerHTML = renderToString(content);
    document.body.append(container);
    expect(container.textContent).toContain("Mandat de maire témoin");
    expect(container.textContent).toContain("Affaire judiciaire témoin");
    expect(container.textContent).toContain("Vérification témoin");
    expect(container.textContent).toContain("Déclaration témoin");
    expect(container.textContent).not.toContain("Vote témoin");
    expect(container.querySelector('a[href="/politiques/temoin/votes"]')).toHaveTextContent(
      "Voir tous les votes parlementaires"
    );
    // The link is served inside the hidden votes panel, never under the tab bar.
    expect(
      container.querySelector('a[href="/politiques/temoin/votes"]')?.closest('[role="tabpanel"]')
    ).toHaveAttribute("hidden");
    expect(container.querySelectorAll('[role="tabpanel"][hidden]')).toHaveLength(5);
    expect(container.querySelector('[role="tabpanel"]:not([hidden])')).toHaveTextContent(
      "Biographie témoin"
    );
    const onRecoverableError = vi.fn();
    let root: ReturnType<typeof hydrateRoot>;
    await act(async () => {
      root = hydrateRoot(container, content, { onRecoverableError });
    });
    expect(container.querySelector('[role="tab"][aria-selected="true"]')).toHaveTextContent(
      "Affaires"
    );
    expect(container.querySelector('[role="tabpanel"]:not([hidden])')).toHaveTextContent(
      "Affaire judiciaire témoin"
    );
    expect(onRecoverableError).not.toHaveBeenCalled();
    act(() => root.unmount());
    container.remove();
  });

  it("ne montre le lien de repli des votes sous aucun onglet et le retire sur l'onglet Votes", () => {
    const { container } = render(content);
    const fallback = () => container.querySelector('a[href="/politiques/temoin/votes"]');
    for (const name of [/profil/i, /carrière/i, /affaires/i]) {
      clickTab(name);
      expect(fallback()?.closest('[role="tabpanel"]')).toHaveAttribute("hidden");
    }
    clickTab(/votes/i);
    expect(fallback()).toBeNull();
    expect(container.querySelector('[role="tabpanel"]:not([hidden])')).toHaveTextContent(
      "Vote témoin"
    );
  });

  it("synchronise les raccourcis et le retour navigateur sans navigation serveur", () => {
    renderTabs("");
    act(() => {
      window.history.pushState(null, "", "?tab=affaires#affaires");
      window.dispatchEvent(new Event(PROFILE_TAB_CHANGE_EVENT));
    });
    expect(screen.getByRole("tab", { name: /affaires/i })).toHaveAttribute("aria-selected", "true");
    act(() => {
      window.history.replaceState(null, "", "?tab=carriere");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(screen.getByRole("tab", { name: /carrière/i })).toHaveAttribute("aria-selected", "true");
    expect(routerReplace).not.toHaveBeenCalled();
    expect(routerPush).not.toHaveBeenCalled();
  });

  it("conserve les autres paramètres et le fragment en nettoyant un onglet inconnu", () => {
    renderTabs("tab=inconnu&origine=test#repere");
    expect(window.location.search).toBe("?origine=test");
    expect(window.location.hash).toBe("#repere");
  });
});
