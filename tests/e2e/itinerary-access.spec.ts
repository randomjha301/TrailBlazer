import { expect, test } from "@playwright/test";

test("itinerary reads, event streams and writes require sign-in", async ({ request, baseURL }) => {
  const trip = "/api/v1/trips/eaeaa077-9751-4cfc-ac12-2ca09fe0238f";
  for (const path of ["itinerary", "itinerary/events", "activity"]) {
    const response = await request.get(`${trip}/${path}`);
    expect(response.status()).toBe(401);
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
  if (baseURL) {
    const response = await request.delete(`${trip}/stops/eaeaa077-9751-4cfc-ac12-2ca09fe0238f`, {
      headers: { Origin: new URL(baseURL).origin }, data: {},
    });
    expect(response.status()).toBe(401);
  }
});
