"use client";

import { Dialog, DropdownMenu } from "radix-ui";
import { CalendarDays, Info, ShieldCheck } from "lucide-react";
import { useRef, useState } from "react";
import type { CrewMember } from "@/contracts/crew";
import { participationInput } from "@/contracts/trips";
import { Button } from "@/components/ui/button";
import { CrewAvatar, CrewBadge, CrewDialog, CrewIdentity, CrewMenu } from "./crew-ui";
import { localDateInput, participationInstant, participationStatus } from "./crew-dates";
import { InputError, MutationForm } from "./mutation-form";

function MemberIdentity({ member, you }: { member: CrewMember; you?: boolean }) {
  return <CrewIdentity name={member.display_name} username={member.username} you={you}
    avatar={<CrewAvatar name={member.display_name} identity={member.user_id} photo={member.avatar_url} />} />;
}

function EditParticipation({ member, trip, zone, onSaved }: {
  member: CrewMember; trip: string; zone: string; onSaved: () => void;
}) {
  const [untilEnd, setUntilEnd] = useState(!member.left_at);
  const admin = member.role === "admin";
  return <MutationForm path={`/trips/${trip}/members/${member.id}`} method="PATCH" label="Save changes"
    pendingLabel="Saving…" onSaved={onSaved}
    beforeSubmit={<Dialog.Close asChild><Button type="button" variant="secondary">Cancel</Button></Dialog.Close>}
    payload={(data) => {
      const joinedAt = participationInstant(String(data.get("joined")), zone, member.joined_at);
      if (!joinedAt) throw new InputError("Choose a valid joining date and time in the trip’s time zone.");
      const leftAt = admin || untilEnd ? null : participationInstant(String(data.get("left")), zone, member.left_at);
      if (!admin && !untilEnd && !leftAt) throw new InputError("Choose a valid leaving date and time in the trip’s time zone.");
      const validation = participationInput.safeParse({ joinedAt, leftAt, expectedVersion: member.version });
      if (!validation.success) throw new InputError(validation.error.issues[0].message);
      return validation.data;
    }}>
    <MemberIdentity member={member} />
    <label>Participation starts<input name="joined" type="datetime-local" defaultValue={localDateInput(member.joined_at, zone)} required /></label>
    {admin ? <p className="crew-muted">Admins remain participants through the end of the trip.</p> : <>
      <label>Participation ends<input name="left" type="datetime-local" disabled={untilEnd} required={!untilEnd}
        defaultValue={member.left_at ? localDateInput(member.left_at, zone) : ""} /></label>
      <label className="crew-checkbox"><input type="checkbox" checked={untilEnd}
        onChange={(event) => setUntilEnd(event.currentTarget.checked)} /> Participates until the end of the trip</label>
    </>}
    <p className="crew-note"><Info size={17} aria-hidden="true" /> Participation dates determine who is included by default in expense splits. Existing splits stay as recorded.</p>
  </MutationForm>;
}

export function CrewMemberRow({ member, you, canManage, trip, zone, asOf, tripStatus }: {
  member: CrewMember; you: boolean; canManage: boolean; trip: string; zone: string; asOf: string; tripStatus: string;
}) {
  const [panel, setPanel] = useState<{ mode: "details" | "edit"; member: CrewMember }>();
  const trigger = useRef<HTMLButtonElement>(null);
  const opening = useRef(false);
  const format = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: zone });
  const date = (value: string) => format.format(new Date(value));
  const status = participationStatus(member.joined_at, member.left_at, asOf, tripStatus);
  const admin = member.role === "admin";

  function show(mode: "details" | "edit") {
    opening.current = true;
    setPanel({ mode, member });
  }

  return <li className="crew-row crew-member-row">
    <MemberIdentity member={member} you={you} />
    <div className="crew-row-badges">
      <CrewBadge tone={admin ? "violet" : "neutral"}>{admin && <ShieldCheck size={14} aria-hidden="true" />}{admin ? "Admin" : "Member"}</CrewBadge>
      <CrewBadge tone={status === "Participating" ? "green" : status === "Starts later" ? "amber" : "neutral"}>{status}</CrewBadge>
    </div>
    <dl className="crew-dates"><div><dt>Starts</dt><dd><time dateTime={member.joined_at}>{date(member.joined_at)}</time></dd></div>
      <div><dt>Ends</dt><dd>{member.left_at ? <time dateTime={member.left_at}>{date(member.left_at)}</time> : "Through trip end"}</dd></div></dl>
    <div className="crew-row-actions">
      <CrewMenu label={`Actions for ${member.display_name}`} triggerRef={trigger} onCloseAutoFocus={(event) => {
        if (opening.current) { event.preventDefault(); opening.current = false; }
      }}>
        <DropdownMenu.Item className="crew-menu-item" onSelect={() => show("details")}><Info size={16} aria-hidden="true" /> Member details</DropdownMenu.Item>
        {canManage && <DropdownMenu.Item className="crew-menu-item" onSelect={() => show("edit")}><CalendarDays size={16} aria-hidden="true" /> Edit participation</DropdownMenu.Item>}
      </CrewMenu>
    </div>
    <Dialog.Root open={!!panel} onOpenChange={(open) => { if (!open) setPanel(undefined); }}>
      {panel && <CrewDialog title={panel.mode === "edit" ? "Edit participation" : "Member details"} description={`Times shown in ${zone}.`}
        onCloseAutoFocus={(event) => { event.preventDefault(); trigger.current?.focus(); }}>
        {panel.mode === "edit" ? <EditParticipation member={panel.member} trip={trip} zone={zone} onSaved={() => setPanel(undefined)} />
          : <div className="crew-stack"><MemberIdentity member={panel.member} you={you} />
            <dl className="crew-dates"><div><dt>Membership accepted</dt><dd><time dateTime={panel.member.accepted_at}>{date(panel.member.accepted_at)}</time></dd></div></dl>
          </div>}
      </CrewDialog>}
    </Dialog.Root>
  </li>;
}
