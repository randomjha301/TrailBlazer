import { cache } from "react";
import { redirect } from "next/navigation";
import { database, supabaseConfig } from "./supabase";
import { safeNext } from "./origins";
import { profileRow } from "@/contracts/trips";

export const verifiedSession = cache(async () => {
  if (!supabaseConfig()) return null;
  const db = await database();
  const { data, error } = await db.auth.getClaims();
  const id = data?.claims?.sub;
  return !error && typeof id === "string" ? { db, id } : null;
});

export const account = cache(async () => {
  const session = await verifiedSession();
  if (!session) return null;
  const { data, error } = await session.db.from("profiles")
    .select("id, username, display_name, preferred_currency").eq("id", session.id).maybeSingle();
  if (error) throw new Error("Unable to load your profile.");
  return { ...session, profile: data ? profileRow.parse(data) : null };
});

export async function requireAccount(next = "/trips", onboard = true) {
  const returnTo = encodeURIComponent(safeNext(next));
  const current = await account();
  if (!current) redirect(`/login?next=${returnTo}`);
  if (onboard && !current.profile) redirect(`/onboarding?next=${returnTo}`);
  return current;
}
