"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { safeNext, siteOrigin } from "@/server/origins";
import { database, supabaseConfig } from "@/server/supabase";

async function browserOrigin() {
  const request = await headers();
  const origin = siteOrigin(request.get("host"));
  if (!origin || request.get("origin") !== origin) throw new Error("Invalid request origin.");
  return origin;
}

export async function startGoogle(form: FormData) {
  const origin = await browserOrigin();
  const next = safeNext(form.get("next"));
  const callback = new URL("/auth/callback", origin);
  if (!supabaseConfig()) redirect("/login?error=setup");
  const db = await database(true);
  const { data, error } = await db.auth.signInWithOAuth({
    provider: "google", options: { redirectTo: callback.href, skipBrowserRedirect: true },
  });
  if (error || !data.url) redirect(`/login?error=sign-in&next=${encodeURIComponent(next)}`);
  (await cookies()).set("trailblazer-auth-next", next, {
    httpOnly: true, sameSite: "lax", secure: origin.startsWith("https:"), path: "/auth/callback", maxAge: 600,
  });
  redirect(data.url);
}

export async function signOut() {
  await browserOrigin();
  if (!supabaseConfig()) redirect("/login?error=setup");
  const db = await database(true);
  const { error } = await db.auth.signOut({ scope: "local" });
  if (error) redirect("/profile?error=sign-out");
  redirect("/");
}
