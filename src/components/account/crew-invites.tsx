"use client";

import { Check, Clipboard, Link2, LoaderCircle, Mail, QrCode, Search, UserPlus, X } from "lucide-react";
import { Dialog, Tabs } from "radix-ui";
import QRCode from "qrcode";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type Ref } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { createdInvite, crewSearchResults, type CrewInvite, type CrewSnapshot } from "@/contracts/crew";
import { apiErrorMessage } from "@/contracts/api-response";
import { token, username } from "@/contracts/trips";
import { CrewAvatar, CrewBadge, CrewDialog, CrewIdentity } from "./crew-ui";
import { InputError, MutationForm } from "./mutation-form";

const inviteMethods = [
  { id: "username", label: "Username", Icon: UserPlus },
  { id: "link", label: "Invite link", Icon: Link2 },
  { id: "qr", label: "QR code", Icon: QrCode },
] as const;
export type InviteMethod = (typeof inviteMethods)[number]["id"];
export type ShareableInvite = { id: string; link: string; code: string; expiresAt: string };
type SearchResult = z.infer<typeof crewSearchResults>[number];

function CopyInvite({ value, label }: { value: string; label: "link" | "code" }) {
  const [status, setStatus] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus(`Invitation ${label} copied.`);
    } catch {
      setStatus(`Copy failed. Select and copy the invitation ${label} manually.`);
    }
  }
  return <div className="crew-copy">
    <label>Invitation {label}<input readOnly value={value} onFocus={(event) => event.currentTarget.select()} /></label>
    <Button type="button" variant="secondary" onClick={copy}><Clipboard size={16} aria-hidden="true" /> Copy {label}</Button>
    <p className="crew-muted" role="status" hidden={!status}>{status}</p>
  </div>;
}

function InviteQr({ link }: { link: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!canvas.current) return;
    let active = true;
    QRCode.toCanvas(canvas.current, link, { width: 208 }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [link]);
  return <div className="crew-qr">
    <canvas ref={canvas} role="img" aria-label="QR code for this trip invitation" hidden={failed} />
    {failed && <p role="alert">The QR code couldn’t load. Share the invitation link or code instead.</p>}
  </div>;
}

function SearchInviteRow({ user, trip, crew }: { user: SearchResult; trip: string; crew: CrewSnapshot }) {
  const [confirmedAt, setConfirmedAt] = useState<string>();
  const router = useRouter();
  const state = crew.members.some((member) => member.user_id === user.id) ? "Joined"
    : confirmedAt === crew.asOf ? "Pending" : crew.recipientStates[user.id];
  return <li className="crew-search-row">
    <CrewIdentity name={user.displayName} username={user.username}
      avatar={<CrewAvatar name={user.displayName} identity={user.id} photo={user.avatarUrl} />} />
    {state === "Joined" ? <CrewBadge tone="green"><Check size={15} aria-hidden="true" /> Joined</CrewBadge>
      : state === "Pending" ? <CrewBadge tone="violet"><Check size={15} aria-hidden="true" /> Invite sent</CrewBadge>
      : <MutationForm inline path={`/trips/${trip}/invites`} label={state ? "Invite again" : "Invite"}
        pendingLabel="Sending…" retryLabel="Retry invite" submitContext={`@${user.username}`}
        payload={(_, key) => ({ kind: "targeted", targetUserId: user.id, idempotencyKey: key })}
        onSaved={(data) => { createdInvite.parse(data); setConfirmedAt(crew.asOf); }}
        onRejected={(status) => { if (status === 409) router.refresh(); }} />}
  </li>;
}

function UsernameInvites({ trip, crew }: { trip: string; crew: CrewSnapshot }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [error, setError] = useState("");
  const [searching, setSearching] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  function clear() {
    request.current?.abort();
    request.current = null;
    setQuery(""); setResults(null); setError(""); setSearching(false);
    input.current?.focus();
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current) return;
    const prefix = username.safeParse(query);
    setResults(null);
    if (!prefix.success) { setError("Enter 3–24 letters, numbers or underscores."); return; }
    setError(""); setSearching(true);
    const controller = new AbortController();
    request.current = controller;
    try {
      const response = await fetch(`/api/v1/users?username=${encodeURIComponent(prefix.data)}`, { cache: "no-store", signal: controller.signal });
      const data: unknown = await response.json();
      if (controller.signal.aborted) return;
      if (response.ok) {
        setResults(z.object({ data: crewSearchResults }).parse(data).data);
        router.refresh();
      } else {
        setError(apiErrorMessage(data, "Username search failed. Try again."));
      }
    } catch {
      if (!controller.signal.aborted) setError("Username search failed. Check your connection and try again.");
    } finally {
      if (request.current === controller) { request.current = null; setSearching(false); }
    }
  }

  return <div className="crew-stack">
    <form onSubmit={search} className="crew-search" aria-busy={searching}>
      <div className="crew-search-input">
        <Search size={18} aria-hidden="true" />
        <input ref={input} aria-label="Find by username" placeholder="Search username" value={query} autoCapitalize="none"
          autoComplete="off" maxLength={24} onChange={(event) => { setQuery(event.target.value); setError(""); }} />
        {query && <Button type="button" variant="ghost" className="crew-icon-button" aria-label="Clear username" onClick={clear}><X size={17} aria-hidden="true" /></Button>}
      </div>
      <Button type="submit" disabled={searching}>{searching && <LoaderCircle className="crew-spin" size={16} aria-hidden="true" />} {searching ? "Searching…" : "Search"}</Button>
    </form>
    {searching && <p className="crew-muted" role="status">Looking for matching usernames…</p>}
    {error && <p role="alert" className="crew-error">{error}</p>}
    {results?.length === 0 && <p role="status">No matching usernames. Try a different spelling.</p>}
    {!!results?.length && <ul className="crew-search-results" aria-label="Username search results">
      {results.map((user) => <SearchInviteRow key={user.id} user={user} trip={trip} crew={crew} />)}
    </ul>}
  </div>;
}

export function InviteDrawer({ trip, crew, method, open, share, onOpenChange, onMethodChange, onCreated, restoreFocus, triggerRef }: {
  trip: string; crew: CrewSnapshot; method: InviteMethod; open: boolean; share?: ShareableInvite;
  onOpenChange: (open: boolean) => void; onMethodChange: (method: InviteMethod) => void;
  onCreated: (invite: ShareableInvite) => void; restoreFocus: () => void;
  triggerRef: Ref<HTMLButtonElement>;
}) {
  return <Dialog.Root open={open} onOpenChange={onOpenChange}>
    <Dialog.Trigger asChild><Button ref={triggerRef}><UserPlus size={18} aria-hidden="true" /> Invite people</Button></Dialog.Trigger>
    <CrewDialog title="Invite people" description="Choose how to share this trip." drawer
      onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus(); }}>
      <Tabs.Root value={method} onValueChange={(value) => onMethodChange(inviteMethods.find(({ id }) => id === value)?.id ?? "username")} className="crew-stack">
        <Tabs.List className="crew-segments" aria-label="Invitation method">
          {inviteMethods.map(({ id, label, Icon }) => <Tabs.Trigger value={id} key={id}><Icon size={16} aria-hidden="true" /> {label}</Tabs.Trigger>)}
        </Tabs.List>
        <Tabs.Content value="username"><UsernameInvites trip={trip} crew={crew} /></Tabs.Content>
        <Tabs.Content value="link" className="crew-stack">
          <p className="crew-muted">Share a reusable link or invitation code with your travel crew.</p>
          {share && <><CopyInvite key={share.id} value={share.link} label="link" />
            <CopyInvite key={`${share.id}-code`} value={share.code} label="code" /></>}
        </Tabs.Content>
        <Tabs.Content value="qr" className="crew-stack">
          <p className="crew-muted">Ask them to scan this code with their phone camera, open the link and sign in to join.</p>
          {share && <InviteQr key={share.id} link={share.link} />}
        </Tabs.Content>
      </Tabs.Root>
      {method !== "username" && <MutationForm key={share?.id ?? "new"} path={`/trips/${trip}/invites`}
        label={share ? "Generate another link" : method === "qr" ? "Generate QR code" : "Create invite link"}
        pendingLabel="Generating…" retryLabel="Try again" payload={(_, key) => ({ kind: "link", idempotencyKey: key })}
        onSaved={(data) => {
          const invite = createdInvite.parse(data);
          if (!invite.link || !invite.expiresAt) throw new InputError("The original link is unavailable. Generate a new link to share.");
          onCreated({ id: invite.id, expiresAt: invite.expiresAt, link: invite.link, code: token.parse(new URL(invite.link).pathname.split("/").at(-1)) });
        }} />}
    </CrewDialog>
  </Dialog.Root>;
}

export function RecentInvitation({ invite, trip, zone, canManage, share, openShare }: {
  invite: CrewInvite; trip: string; zone: string; canManage: boolean; share?: ShareableInvite;
  openShare: (method: "link" | "qr", button: HTMLButtonElement) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [copied, setCopied] = useState(false);
  const row = useRef<HTMLLIElement>(null);
  const revoke = useRef<HTMLButtonElement>(null);
  const wasRevoked = useRef(false);
  const link = invite.kind === "link";
  const name = link ? "Shareable invite link" : invite.display_name ?? "Username invitation";
  const available = invite.state === "Active" || invite.state === "Pending";
  const tone = invite.state === "Pending" ? "violet" : invite.state === "Active" || invite.state === "Accepted" || invite.state === "Joined" ? "green"
    : invite.state === "Revoked" ? "red" : "neutral";
  const formatted = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: zone }).format(new Date(invite.expires_at));
  return <li className="crew-row crew-invitation-row" ref={row} tabIndex={-1}>
    <CrewIdentity name={name} username={invite.username} avatar={link || !invite.display_name
      ? <span className="crew-avatar" data-tone={link ? "lavender" : "warm"} aria-hidden="true">{link ? <Link2 size={20} /> : <Mail size={20} />}</span>
      : <CrewAvatar name={name} identity={invite.username ?? invite.id} photo={invite.avatar_url} />} />
    <div className="crew-row-badges"><CrewBadge tone={tone}>{invite.state}</CrewBadge></div>
    <div className="crew-invite-meta"><span>{link ? "Reusable link" : "Personal invitation"}</span>
      <span className="crew-muted">Expires <time dateTime={invite.expires_at}>{formatted}</time></span></div>
    {available && <div className="crew-row-actions">
      {share && canManage && <>
        <Button type="button" variant="secondary" className="crew-icon-button" aria-label="Copy invitation link"
          onClick={async (event) => {
            const button = event.currentTarget;
            try { await navigator.clipboard.writeText(share.link); setCopied(true); }
            catch { openShare("link", button); }
          }}>{copied ? <Check size={18} aria-hidden="true" /> : <Clipboard size={18} aria-hidden="true" />}</Button>
        <span className="sr-only" role="status">{copied ? "Invitation link copied." : ""}</span>
        <Button type="button" variant="secondary" className="crew-icon-button" aria-label="Show invitation QR code"
          onClick={(event) => openShare("qr", event.currentTarget)}><QrCode size={18} aria-hidden="true" /></Button>
      </>}
      {canManage && <Dialog.Root open={confirm} onOpenChange={setConfirm}>
        <Dialog.Trigger asChild><Button ref={revoke} variant="secondary" className="crew-danger" aria-label={`Revoke ${name}`}>
          Revoke<span className="sr-only"> invitation</span></Button></Dialog.Trigger>
        <CrewDialog title="Revoke invitation?" description={link ? "Anyone with this link, QR code or invitation code will lose the ability to join with it." : `This will cancel the pending invitation for ${name}.`}
          onCloseAutoFocus={(event) => { event.preventDefault(); (wasRevoked.current ? row.current : revoke.current)?.focus(); wasRevoked.current = false; }}>
          <MutationForm inline path={`/trips/${trip}/invites/${invite.id}/revoke`} label="Revoke invitation" pendingLabel="Revoking…"
            buttonClassName="crew-danger" beforeSubmit={<Dialog.Close asChild><Button variant="secondary" type="button">Cancel</Button></Dialog.Close>}
            onSaved={() => { wasRevoked.current = true; setConfirm(false); }} />
        </CrewDialog>
      </Dialog.Root>}
    </div>}
  </li>;
}
