import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Workspace } from "@/components/account/workspace";
import { AcceptInvite } from "@/components/account/invite-forms";
import { Button } from "@/components/ui/button";
import { startGoogle } from "@/app/auth/actions";
import { account } from "@/server/session";
import { invitePreview } from "@/server/trip-service";
import { token as tokenSchema } from "@/contracts/trips";

export default async function Join({ params }: PageProps<"/join/[token]">) {
  const { token } = await params;
  if (!tokenSchema.safeParse(token).success) notFound();
  const current = await account();
  if (!current) return <Workspace title="Join a trip">
    <section className="panel account-card">
      <p>Sign in to see the invitation details.</p>
      <form action={startGoogle}><input type="hidden" name="next" value={`/join/${token}`} />
        <Button type="submit">Continue with Google</Button></form>
    </section>
  </Workspace>;
  if (!current.profile) redirect(`/onboarding?next=${encodeURIComponent(`/join/${token}`)}`);
  const invite = await invitePreview(current.db,token);
  if (invite?.member_trip_id) return <Workspace title="Already joined the trip">
    <section className="panel account-card">
      <p>You&apos;re already a member of {invite.trip_name}.</p>
      <Button asChild><Link href={`/trips/${invite.member_trip_id}/overview`}>Open trip</Link></Button>
    </section>
  </Workspace>;
  return <Workspace title={invite ? `Join ${invite.trip_name}` : "Invitation unavailable"}>
    <section className="panel account-card">
      {invite ? <AcceptInvite path="/join" token={token} /> : <p>Ask the trip admin for a fresh invitation link or code.</p>}
    </section>
  </Workspace>;
}
