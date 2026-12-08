import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Workspace } from "@/components/account/workspace";
import { AcceptInvite, DeclineInvite } from "@/components/account/invite-forms";
import { requireAccount } from "@/server/session";
import { incomingInvites } from "@/server/trip-service";

export default async function Invitations() {
  const { db } = await requireAccount("/invitations");
  const invites = await incomingInvites(db);
  return <Workspace title="Invitations">
    <div className="account-tabs">
      <Button asChild variant="secondary"><Link href="/join">Join with an invitation code</Link></Button>
    </div>
    {invites.length ? <ul className="account-grid">{invites.map((invite) => <li className="panel" key={invite.id}>
      <h2>{invite.trip_name}</h2><p>Invited by @{invite.inviter_username}</p>
      <div className="account-tabs"><AcceptInvite path={`/invitations/${invite.id}/accept`} /><DeclineInvite invite={invite.id} /></div>
    </li>)}</ul> : <section className="panel"><p>You have no pending invitations.</p></section>}
  </Workspace>;
}
