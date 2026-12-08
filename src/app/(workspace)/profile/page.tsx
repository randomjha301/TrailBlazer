import { Workspace } from "@/components/account/workspace";
import { ProfileForm } from "@/components/account/trip-forms";
import { signOut } from "@/app/auth/actions";
import { Button } from "@/components/ui/button";
import { requireAccount } from "@/server/session";

export default async function Profile({ searchParams }: PageProps<"/profile">) {
  const { profile } = await requireAccount("/profile");
  return <Workspace title="Your profile">
    <section className="panel account-card"><ProfileForm profile={profile ?? undefined} />
      {(await searchParams).error && <p role="alert">Sign-out couldn’t finish. Try again.</p>}
      <form action={signOut}><Button variant="secondary" type="submit">Sign out</Button></form>
    </section>
  </Workspace>;
}
