import { expect, test } from "@playwright/test";

test("financial reads and mutations require an authenticated session", async ({ request, baseURL }) => {
  const trip = "/api/v1/trips/eaeaa077-9751-4cfc-ac12-2ca09fe0238f";
  for (const path of ["overview", "balances", "planned-costs", "expenses", "expense-eligibility"]) {
    const response = await request.get(`${trip}/${path}`);
    expect(response.status()).toBe(401);
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
  expect((await request.post(`${trip}/expenses`, { data: {} })).status()).toBe(403);
  if (baseURL) {
    const response = await request.post(`${trip}/expenses/preview`, { headers: { Origin: new URL(baseURL).origin }, data: {} });
    expect(response.status()).toBe(401);
  }
});
