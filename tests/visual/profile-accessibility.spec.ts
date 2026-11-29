import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

for (const theme of ["light", "dark"]) {
  for (const width of [320, 393, 1280]) {
    test(`compteurs et onglets accessibles, ${theme}, ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(
        `/iframe.html?id=politicians-profileaccessibility--regression&globals=theme:${theme}`
      );
      await expect(page.getByRole("tab", { name: "Profil", exact: true })).toBeVisible();
      const result = await new AxeBuilder({ page })
        .include("#storybook-root")
        .withRules(["color-contrast", "scrollable-region-focusable"])
        .analyze();
      expect(result.violations).toEqual([]);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
      ).toBe(true);
    });
  }
}

test("défilement, flèches, aller et retour avec Tab sans piège clavier", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto("/iframe.html?id=politicians-profileaccessibility--regression");
  const viewport = page.getByRole("region", { name: "Défilement des onglets" });
  const before = page.getByRole("button", { name: "Avant les onglets" });
  await before.focus();
  await page.keyboard.press("Tab");
  await expect(viewport).toBeFocused();
  await page.keyboard.press("Tab");
  const first = page.getByRole("tab", { name: "Profil", exact: true });
  await expect(first).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Carrière", exact: true })).toBeFocused();
  await page.keyboard.press("End");
  const last = page.getByRole("tab", { name: /Affaires/ });
  await expect(last).toBeFocused();
  await expect(last).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => viewport.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("tabpanel")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Après les onglets" })).toBeFocused();
  await first.focus();
  await page.keyboard.press("Shift+Tab");
  await expect(viewport).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(before).toBeFocused();
  expect(
    (
      await new AxeBuilder({ page })
        .include("#storybook-root")
        .withRules(["scrollable-region-focusable"])
        .analyze()
    ).violations
  ).toEqual([]);
});
