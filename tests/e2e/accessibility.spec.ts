import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.use({ screenshot: "off" });

const publicPages = [
  ["/", "Good trips. Great company. Zero money confusion."],
  ["/privacy", "Privacy Policy"],
  ["/terms", "Terms of Service"],
  ["/demo?new=1", "Konkan coast getaway"],
] as const;

for (const [path, heading] of publicPages) {
  test(`public page ${path} has no axe WCAG A/AA violations`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations).toEqual([]);
  });
}
