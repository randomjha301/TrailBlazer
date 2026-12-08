import { TripNav, Workspace } from "@/components/account/workspace";
import { InviteControls, ParticipationForm, RevokeInvite } from "@/components/account/invite-forms";
import { listInvites, roster } from "@/server/trip-service";
import { tripForPage } from "@/server/trip-page";

export default async function MembersPage({ params }: PageProps<"/trips/[tripId]/members">) {
  const { tripId } = await params;
  const { db, trip } = await tripForPage(tripId,"members");
  const editable = trip.role === "admin" && ["planning","ongoing"].includes(trip.status);
  const [members, invites] = await Promise.all([roster(db, tripId), editable ? listInvites(db,tripId) : []]);
  const dates = new Intl.DateTimeFormat("en-IN",{ dateStyle: "medium", timeStyle: "short", timeZone: trip.timezone });
  return <Workspace title="Trip members" description={trip.name}>
    <TripNav id={tripId} />
    <div className="account-grid">
      <section className="panel">
        <h2>Group roster</h2>
        <ul className="account-list">{members.map((member) => <li key={member.id}>
          <strong>{member.display_name}</strong><p>@{member.username} · {member.role}</p>
          <small>Accepted {dates.format(new Date(member.accepted_at))}</small>
          <small>Participates from {dates.format(new Date(member.joined_at))}{member.left_at && ` to ${dates.format(new Date(member.left_at))}`}</small>
          {editable && <ParticipationForm key={member.version} trip={tripId} member={member.id} joinedAt={member.joined_at}
            leftAt={member.left_at} version={member.version} admin={member.role === "admin"} />}
        </li>)}</ul>
      </section>
      {editable && <InviteControls trip={tripId} />}
    </div>
    {editable && invites.length > 0 && <section className="panel account-card">
      <h2>Recent invitations</h2>
      <ul className="account-list invitation-list">{invites.map((invite) => (
        <li key={invite.id}>
          <div><p>{invite.kind === "link" ? "Shareable link" : "Username invitation"} · {invite.state}</p>
            <small>Expires {dates.format(new Date(invite.expires_at))}</small></div>
          {invite.state === "Active" && <RevokeInvite trip={tripId} invite={invite.id} />}
        </li>
      ))}</ul>
    </section>}
  </Workspace>;
}
