"use client";

import { useRef, useState, type FormEvent } from "react";
import QRCode from "qrcode";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { token, uuid } from "@/contracts/trips";
import { MutationForm } from "./mutation-form";

const userResults = z.object({ id: uuid, username: z.string(), displayName: z.string() }).array();
export function InviteControls({ trip }: { trip: string }) {
  const [invitation, setInvitation] = useState<{ link: string; code: string } | null>(null);
  const [linkStatus, setLinkStatus] = useState("");
  const [users, setUsers] = useState<z.infer<typeof userResults>>([]);
  const [searchStatus, setSearchStatus] = useState("");
  const [searching, setSearching] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  async function copy(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); setLinkStatus(`${label} copied.`); }
    catch { setLinkStatus(`Select the invitation ${label.toLowerCase()} and copy it manually.`); }
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = String(new FormData(event.currentTarget).get("username") ?? "");
    setSearching(true);
    setUsers([]);
    setSearchStatus("");
    try {
      const response = await fetch(`/api/v1/users?username=${encodeURIComponent(query)}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) { setSearchStatus(result.error?.message ?? "Search couldn’t finish."); return; }
      const results = userResults.parse(result.data);
      setUsers(results);
      setSearchStatus(results.length ? "" : "No usernames match.");
    } catch { setSearchStatus("Search couldn’t finish. Try again."); }
    finally { setSearching(false); }
  }

  return <section className="panel account-card">
    <h2>Invite people</h2>
    <MutationForm path={`/trips/${trip}/invites`} label="Create invite link"
      payload={(_, key) => ({ kind: "link", idempotencyKey: key })}
      onSaved={(data) => {
        const result = z.object({ link: z.url().optional() }).parse(data);
        if (!result.link) { setLinkStatus("The link has already been created. Generate a new one to share."); return; }
        const code = token.parse(new URL(result.link).pathname.split("/").at(-1));
        setInvitation({ link: result.link, code });
        setLinkStatus("");
        if (canvas.current) QRCode.toCanvas(canvas.current, result.link, { width: 196 }).catch(() => setLinkStatus("The link is ready. The QR code couldn’t be generated."));
      }} />
    <div hidden={!invitation} className="account-form">
      {invitation && <>
        <label>Invitation link<input readOnly value={invitation.link} onFocus={(event) => event.currentTarget.select()} /></label>
        <Button type="button" variant="secondary" onClick={() => copy(invitation.link, "Link")}>Copy link</Button>
        <label>Invitation code<input readOnly value={invitation.code} onFocus={(event) => event.currentTarget.select()} /></label>
        <Button type="button" variant="secondary" onClick={() => copy(invitation.code, "Code")}>Copy code</Button>
      </>}
      <canvas ref={canvas} aria-label="QR code for the invitation link" role="img" />
    </div>
    {linkStatus && <p role="status">{linkStatus}</p>}
    <form className="account-form" onSubmit={search}>
      <label>Find by username<input name="username" minLength={3} maxLength={24} pattern="[a-zA-Z0-9_]+" required /></label>
      <Button type="submit" variant="secondary" disabled={searching}>{searching ? "Searching…" : "Search usernames"}</Button>
      {searchStatus && <p role="status">{searchStatus}</p>}
    </form>
    {users.length > 0 && <ul className="account-list invitation-list invitation-search-results">{users.map((user) => <li key={user.id}>
      <span>{user.displayName} · @{user.username}</span>
      <MutationForm inline path={`/trips/${trip}/invites`} label={`Invite @${user.username}`}
        payload={(_, key) => ({ kind: "targeted", targetUserId: user.id, idempotencyKey: key })} />
    </li>)}</ul>}
  </section>;
}

export function AcceptInvite({ path, token }: { path: string; token?: string }) {
  return <MutationForm inline path={path} label="Join trip" payload={(_, key) => ({
    idempotencyKey: key, ...(token ? { token } : {}),
  })} onSaved={(data) => {
    const { tripId } = z.object({ tripId: uuid }).parse(data);
    return `/trips/${tripId}/overview`;
  }} />;
}

export function RevokeInvite({ trip, invite }: { trip: string; invite: string }) {
  return <MutationForm inline path={`/trips/${trip}/invites/${invite}/revoke`} label="Revoke invite" />;
}

export function DeclineInvite({ invite }: { invite: string }) {
  return <MutationForm inline path={`/invitations/${invite}/decline`} label="Decline" />;
}

export function ParticipationForm({ trip, member, joinedAt, leftAt, version, admin }: {
  trip: string; member: string; joinedAt: string; leftAt: string | null; version: number; admin: boolean;
}) {
  return <details>
    <summary>Edit participation dates</summary>
    <MutationForm path={`/trips/${trip}/members/${member}`} method="PATCH" label="Save participation"
      payload={(data) => ({ joinedAt: data.get("joinedAt"), leftAt: data.get("leftAt") || null, expectedVersion: version })}>
      <label>Joined at<input name="joinedAt" defaultValue={joinedAt} required /></label>
      {!admin && <label>Left at <small>Optional</small><input name="leftAt" defaultValue={leftAt ?? ""} /></label>}
      <small>Use an ISO time with a UTC offset, such as 2026-12-08T10:00:00+05:30.</small>
    </MutationForm>
  </details>;
}
