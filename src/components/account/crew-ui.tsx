"use client";

import { Avatar, Dialog, DropdownMenu } from "radix-ui";
import { Ellipsis, X } from "lucide-react";
import type { ComponentProps, ReactNode, Ref } from "react";
import { Button } from "@/components/ui/button";

function googlePhoto(value: string | null | undefined) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password && !url.port && /^lh\d+\.googleusercontent\.com$/.test(url.hostname)) return url.href;
  } catch { /* The initials cover unavailable photos. */ }
}

export function CrewAvatar({ name, identity, photo }: { name: string; identity: string; photo?: string | null }) {
  const colors = ["lavender", "mint", "warm", "rose"];
  const tone = Array.from(identity).reduce((hash, char) => (hash * 31 + char.codePointAt(0)!) >>> 0, 0);
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0] ?? "").join("").toUpperCase();
  return <Avatar.Root className="crew-avatar" data-tone={colors[tone % colors.length]} aria-hidden="true">
    <Avatar.Image src={googlePhoto(photo)} alt="" referrerPolicy="no-referrer" />
    <Avatar.Fallback>{initials || "?"}</Avatar.Fallback>
  </Avatar.Root>;
}

export function CrewIdentity({ name, username, avatar, you }: { name: string; username?: string | null; avatar: ReactNode; you?: boolean }) {
  return <div className="crew-identity">
    {avatar}<div><strong>{name} {you && <span className="crew-muted">(You)</span>}</strong>
      {username && <p className="crew-muted">@{username}</p>}</div>
  </div>;
}

export function CrewBadge({ tone, children }: { tone: "violet" | "green" | "amber" | "neutral" | "red"; children: ReactNode }) {
  return <span className="crew-badge" data-tone={tone}>{children}</span>;
}

export function CrewMenu({ label, children, triggerRef, ...props }: ComponentProps<typeof DropdownMenu.Content> & {
  label: string; triggerRef?: Ref<HTMLButtonElement>;
}) {
  return <DropdownMenu.Root>
    <DropdownMenu.Trigger asChild><Button ref={triggerRef} variant="ghost" className="crew-icon-button" aria-label={label}>
      <Ellipsis size={20} aria-hidden="true" />
    </Button></DropdownMenu.Trigger>
    <DropdownMenu.Portal><DropdownMenu.Content {...props} className="crew-menu" align="end" sideOffset={6}>
      {children}
    </DropdownMenu.Content></DropdownMenu.Portal>
  </DropdownMenu.Root>;
}

export function CrewDialog({ title, description, drawer, children, ...props }: ComponentProps<typeof Dialog.Content> & {
  title: string; description: string; drawer?: boolean;
}) {
  return <Dialog.Portal>
    <Dialog.Overlay className="crew-overlay" />
    <Dialog.Content {...props} className={drawer ? "crew-dialog crew-drawer" : "crew-dialog crew-modal"}>
      <div className="crew-dialog-header">
        <div><Dialog.Title>{title}</Dialog.Title><Dialog.Description>{description}</Dialog.Description></div>
        <Dialog.Close asChild><Button variant="ghost" className="crew-icon-button" aria-label="Close dialog"><X size={20} aria-hidden="true" /></Button></Dialog.Close>
      </div>
      {children}
    </Dialog.Content>
  </Dialog.Portal>;
}
