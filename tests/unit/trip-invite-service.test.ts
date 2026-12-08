import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { createInvite } from "../../src/server/trip-service";

const trip = "297fe922-3e46-4f67-939e-153550ac2a13";
const targetUserId = "297fe922-3e46-4f67-939e-153550ac2a14";
const idempotencyKey = "297fe922-3e46-4f67-939e-153550ac2a15";
const origin = "https://trailblazer.example";
const input = { kind: "targeted", targetUserId, idempotencyKey } as const;

function inviteDatabase(code: string, members: { user_id: string }[] = []) {
  const fetch = vi.fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(Response.json({ code, message: "Rejected" }, { status: Number(code.slice(2)) }))
    .mockResolvedValueOnce(Response.json(members));
  const db = createClient("https://supabase.example", "fixture-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch },
  });
  return { db, fetch };
}

it("explains a rejected targeted invite when the recipient already belongs to the trip", async () => {
  const { db, fetch } = inviteDatabase("PT422", [{ user_id: targetUserId }]);
  await expect(createInvite(db, trip, input, origin)).rejects.toMatchObject({
    status: 409,
    message: "This user has already joined the trip.",
  });
  const lookup = new URL(String(fetch.mock.calls[1][0]));
  expect(lookup.searchParams.get("trip_id")).toBe(`eq.${trip}`);
  expect(lookup.searchParams.get("user_id")).toBe(`eq.${targetUserId}`);
});

it("preserves unrelated invite errors", async () => {
  const invalid = inviteDatabase("PT422");
  await expect(createInvite(invalid.db, trip, input, origin)).rejects.toMatchObject({ status: 422 });

  const forbidden = inviteDatabase("PT403");
  await expect(createInvite(forbidden.db, trip, input, origin)).rejects.toMatchObject({ status: 403 });
  expect(forbidden.fetch).toHaveBeenCalledTimes(1);
});
