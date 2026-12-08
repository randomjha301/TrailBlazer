"use client";

import { Mail, ShieldCheck, Users, type LucideIcon } from "lucide-react";
import { useRef, useState } from "react";
import type { CrewSnapshot } from "@/contracts/crew";
import { InviteDrawer, RecentInvitation, type InviteMethod, type ShareableInvite } from "./crew-invites";
import { CrewMemberRow } from "./crew-members";
import { TripNav, Workspace } from "./workspace";

function Summary({ label, count, tone, Icon }: { label: string; count: number | null; tone: string; Icon: LucideIcon }) {
  return <div className="crew-summary-card" data-tone={tone}>
    <span className="crew-summary-icon"><Icon size={20} aria-hidden="true" /></span>
    <dl><dt>{label}</dt><dd>{count ?? <span aria-label="Only trip admins can see this count">—</span>}</dd></dl>
  </div>;
}

export function TripCrew({ trip, name, zone, currentUser, tripStatus, crew }: {
  trip: string; name: string; zone: string; currentUser: string; tripStatus: string; crew: CrewSnapshot;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const relatedButton = useRef<HTMLButtonElement | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [method, setMethod] = useState<InviteMethod>("username");
  const [selected, setSelected] = useState<string>();
  const [generated, setGenerated] = useState<Record<string, ShareableInvite>>({});

  function shareFor(id: string | undefined) {
    if (!id) return undefined;
    const share = generated[id];
    const record = crew.invites.find((invite) => invite.id === id);
    return share && (!record || record.state === "Active") && Date.parse(share.expiresAt) > Date.parse(crew.asOf) ? share : undefined;
  }

  return <Workspace title="Travel crew" description={name} titleAction={crew.canManage &&
    <InviteDrawer trip={trip} crew={crew} method={method} open={drawer} share={shareFor(selected)} triggerRef={trigger}
      onOpenChange={(open) => {
        if (open) { relatedButton.current = null; setMethod("username"); }
        setDrawer(open);
      }}
      onMethodChange={setMethod}
      onCreated={(share) => { setGenerated((current) => ({ ...current, [share.id]: share })); setSelected(share.id); }}
      restoreFocus={() => (relatedButton.current?.isConnected ? relatedButton.current : trigger.current)?.focus()} /> }>
    <TripNav id={trip} active="members" />
    <section className="crew-summary" aria-label="Crew summary">
      <Summary label="Members" count={crew.members.length} tone="lavender" Icon={Users} />
      <Summary label="Pending invites" count={crew.pendingCount} tone="warm" Icon={Mail} />
      <Summary label="Admins" count={crew.members.filter((member) => member.role === "admin").length} tone="mint" Icon={ShieldCheck} />
    </section>
    <section className="panel crew-panel" aria-labelledby="crew-members-heading">
      <header><h2 id="crew-members-heading">Group members</h2><p className="crew-muted">Participation times are shown in {zone}.</p></header>
      <ul className="crew-list">{crew.members.map((member) => <CrewMemberRow key={member.id} member={member}
        you={member.user_id === currentUser} canManage={crew.canManage} trip={trip} zone={zone} asOf={crew.asOf} tripStatus={tripStatus} />)}</ul>
    </section>
    <section className="panel crew-panel" aria-labelledby="crew-invites-heading">
      <header><h2 id="crew-invites-heading">Recent invitations</h2></header>
      {crew.pendingCount === null ? <p className="crew-empty">Only trip admins can view invitation records.</p>
        : crew.invites.length === 0 ? <p className="crew-empty">No invitations yet.</p>
        : <ul className="crew-list">{crew.invites.map((invite) => <RecentInvitation key={invite.id} invite={invite} trip={trip} zone={zone}
          canManage={crew.canManage} share={shareFor(invite.id)} openShare={(nextMethod, button) => {
            relatedButton.current = button; setSelected(invite.id); setMethod(nextMethod); setDrawer(true);
          }} />)}</ul>}
    </section>
  </Workspace>;
}
