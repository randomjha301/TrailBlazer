import { expect, test } from "@playwright/test";

const overview = "/trips/konkan-coast/overview";
const viewports = [360, 390, 768, 1024, 1440];
const capture = process.env.PLAYWRIGHT_CAPTURE === "1";

for (const width of viewports) {
  test(`sample overview fits ${width}px`, { tag: "@screenshots" }, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 1000 });
    await page.goto(overview);
    await expect(page.getByRole("heading", { name: "The Konkan Coast" })).toBeVisible();
    await expect(page.getByText("Sample trip", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Today’s itinerary" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Plan", exact: true })).toHaveAttribute("href", "#route");
    const dimensions = await page.evaluate(() => ({
      body: document.documentElement.scrollWidth, viewport: window.innerWidth,
    }));
    expect(dimensions.body).toBe(dimensions.viewport);
    if (capture) await page.screenshot({ path: testInfo.outputPath(`overview-${width}.png`), fullPage: width >= 768 });
  });
}

test("landing links to the labelled sample workspace", { tag: "@screenshots" }, async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Good trips/ })).toBeVisible();
  if (capture) await page.screenshot({ path: testInfo.outputPath("landing-1440.png"), fullPage: true });
  await page.getByRole("link", { name: "Explore sample trip" }).click();
  await expect(page).toHaveURL(new RegExp(overview));
});

test("mobile expense form previews equal shares and restores focus on dismissal", { tag: "@screenshots" }, async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(overview);
  const trigger = page.getByRole("button", { name: "Add expense" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Add an expense" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading")).toBeFocused();
  await dialog.getByRole("button", { name: "Review split" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Enter an amount");
  await dialog.getByLabel(/^Amount/).fill("100");
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await dialog.getByLabel("What was it for?").fill("Group lunch");
  await dialog.getByRole("checkbox", { name: "Neel" }).uncheck();
  if (capture) await page.screenshot({ path: testInfo.outputPath("expense-390.png") });
  await dialog.getByRole("button", { name: "Review split" }).click();
  const review = page.getByRole("dialog", { name: "Review split" });
  await expect(review.getByRole("listitem").filter({ hasText: "Asha" })).toContainText("₹33.34");
  await expect(review.getByRole("listitem").filter({ hasText: "Dev" })).toContainText("₹33.33");
  await expect(review.getByRole("listitem")).toHaveCount(3);
  await expect(review.getByRole("status")).toContainText("preview");
  if (capture) await page.screenshot({ path: testInfo.outputPath("expense-review-390.png") });
  await review.getByRole("button", { name: "Edit details" }).click();
  await expect(dialog.getByLabel("What was it for?")).toHaveValue("Group lunch");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("unknown trip ID returns a helpful 404", async ({ page }) => {
  const response = await page.goto("/trips/unknown/overview");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Trip page not found" })).toBeVisible();
});
