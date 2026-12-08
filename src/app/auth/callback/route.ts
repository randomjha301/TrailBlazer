import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { safeNext, siteOrigin } from "@/server/origins";
import { database, supabaseConfig } from "@/server/supabase";

export async function GET(request: Request) {
  const origin = siteOrigin(request.headers.get("host"));
  if (!origin) return new Response("Unrecognized host", { status: 400 });
  const params = new URL(request.url).searchParams;
  const next = safeNext((await cookies()).get("trailblazer-auth-next")?.value);
  const code = params.get("code");
  const failure = new URL("/login", origin);
  failure.searchParams.set("next", next);
  failure.searchParams.set("error", "sign-in");
  const db = code && supabaseConfig() ? await database(true) : null;
  const result = db && code ? await db.auth.exchangeCodeForSession(code) : null;
  const response = NextResponse.redirect(result && !result.error ? new URL(next, origin) : failure);
  response.cookies.set("trailblazer-auth-next", "", { path: "/auth/callback", maxAge: 0 });
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
