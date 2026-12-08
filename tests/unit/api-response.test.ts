import { describe, expect, it } from "vitest";
import { apiDataResponse, apiErrorMessage, readApiJson } from "@/contracts/api-response";

describe("API response contracts", () => {
  it("requires a data field in successful response envelopes", () => {
    expect(apiDataResponse.parse({ data: { id: "trip-1" } })).toEqual({ data: { id: "trip-1" } });
    expect(apiDataResponse.safeParse({}).success).toBe(false);
    expect(apiDataResponse.safeParse({ result: { id: "trip-1" } }).success).toBe(false);
    expect(apiDataResponse.parse({ data: null }).data).toBeNull();
  });

  it("prefers field errors, then API messages, and falls back for malformed errors", () => {
    expect(apiErrorMessage({ error: { message: "Invalid input", fieldErrors: { title: ["Enter a title."] } } }, "Try again."))
      .toBe("Enter a title.");
    expect(apiErrorMessage({ error: { message: "Not allowed" } }, "Try again.")).toBe("Not allowed");
    expect(apiErrorMessage({ error: null }, "Try again.")).toBe("Try again.");
    expect(apiErrorMessage({ error: { message: "", fieldErrors: { title: [""] } } }, "Try again.")).toBe("Try again.");
  });

  it.each(["<html>Gateway unavailable</html>", '{"data":', ""])("handles an unparseable response body: %j", async (body) => {
    const response = new Response(body, { status: 502 });
    const result = await readApiJson(response);
    expect(apiErrorMessage(result, "Try again.")).toBe("Try again.");
    expect(apiDataResponse.safeParse(result).success).toBe(false);
    expect(response.status).toBe(502);
  });

  it("reads a valid success response without changing its payload", async () => {
    const data = { id: "trip-1", version: 2 };
    expect(apiDataResponse.parse(await readApiJson(Response.json({ data }))).data).toEqual(data);
  });
});
