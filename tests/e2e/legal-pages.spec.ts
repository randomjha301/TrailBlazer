import { expect, test } from "@playwright/test";

for (const [path, title] of [["/privacy", "Privacy Policy"], ["/terms", "Terms of Service"]]) {
  test(`${title} is publicly accessible`, async ({ request }) => {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toContain(`<h1 id="legal-title">${title}</h1>`);
    expect(html).toContain('href="/"');
  });
}
