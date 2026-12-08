import { expect, test } from "@playwright/test";

for (const [width, height] of [[1440, 900], [390, 844]]) {
  test(`protects My trips and renders branded login at ${width}px`, { tag: "@screenshots" }, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.goto("/trips");
    await expect(page).toHaveURL(/\/login\?next=%2Ftrips$/);
    await expect(page.getByRole("heading", { name: "Sign in to TrailBlazer" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: info.outputPath(`login-${width}.png`) });
  });
}

test("anonymous API reads and cross-origin writes are rejected", async ({ request, baseURL }) => {
  const read = await request.get("/api/v1/trips");
  expect(read.status()).toBe(401);
  expect(read.headers()["cache-control"]).toContain("no-store");
  const forbidden = await request.post("/api/v1/trips", { headers: { Origin: "https://foreign.example" }, data: {} });
  expect(forbidden.status()).toBe(403);
  if (baseURL) {
    const anonymous = await request.post("/api/v1/trips", { headers: { Origin: new URL(baseURL).origin }, data: {} });
    expect(anonymous.status()).toBe(401);
  }
});

for (const [width, height] of [[1440, 900], [390, 844]]) {
  test(`invitation code opens the join flow at ${width}px`, { tag: "@screenshots" }, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.goto("/join");
    const code = page.getByLabel("Invitation code", { exact: true });
    await expect(code).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: info.outputPath(`invite-code-${width}.png`) });
    await code.fill("invalid-code");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    const codeError = page.getByRole("alert").and(page.locator("#invitation-code-error"));
    await expect(codeError).toContainText("64-character invitation code");const syntheticCode = "ab".repeat(32);
    await code.fill(` ${syntheticCode.toUpperCase()} `);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/join/${syntheticCode}$`));
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  });
}

test("sign-in callback rejects a missing authorization code and an external return", async ({ request }) => {
  const response = await request.get("/auth/callback?next=https://foreign.example", { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  const destination = new URL(response.headers().location);
  expect(destination.pathname).toBe("/login");
  expect(destination.searchParams.get("next")).toBe("/trips");
});
