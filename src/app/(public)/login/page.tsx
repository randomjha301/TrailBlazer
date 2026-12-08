import Link from "next/link";
import { startGoogle } from "@/app/auth/actions";
import { Wordmark } from "@/components/shared/wordmark";
import { Button } from "@/components/ui/button";
import { referenceUrl } from "@/components/trips/reference-data";
import { safeNext } from "@/server/origins";

export default async function Login({ searchParams }: PageProps<"/login">) {
  const query = await searchParams;
  return <main id="main-content" className="account-login">
    <Wordmark />
    <section className="panel account-card">
      <h1>Sign in to TrailBlazer</h1>
      <p>Use your Google account to plan with your group.</p>
      {query.error && <p role="alert">Sign-in couldn’t finish. Try again.</p>}
      <form action={startGoogle}>
        <input type="hidden" name="next" value={safeNext(query.next)} />
        <Button type="submit">Continue with Google</Button>
      </form>
      <Link className="text-link" href={referenceUrl}>Explore the sample trip</Link>
    </section>
  </main>;
}
