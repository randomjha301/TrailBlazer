import { z } from "zod";
import { memberRow, uuid } from "./trips";

const inviteState = z.enum(["Pending", "Active", "Accepted", "Declined", "Expired", "Revoked", "Joined"]);
const identity = z.object({ display_name: z.string().nullable(), username: z.string().nullable(), avatar_url: z.string().nullable() });
const crewMember = memberRow.extend({ avatar_url: identity.shape.avatar_url });
const crewInvite = identity.extend({ id: uuid, kind: z.enum(["targeted", "link"]), state: inviteState, expires_at: z.iso.datetime({ offset: true }) });

export const crewSnapshot = z.object({
  asOf: z.iso.datetime({ offset: true }), canManage: z.boolean(), pendingCount: z.int().nonnegative().nullable(),
  members: crewMember.array(), invites: crewInvite.array(), recipientStates: z.record(uuid, inviteState),
});
export const crewSearchResults = z.object({ id: uuid, username: z.string(), displayName: z.string(), avatarUrl: z.string().nullable() }).array();
export const createdInvite = z.object({ id: uuid, link: z.url().optional(), expiresAt: z.iso.datetime({ offset: true }).optional() });
export type CrewSnapshot = z.infer<typeof crewSnapshot>;
export type CrewMember = z.infer<typeof crewMember>;
export type CrewInvite = z.infer<typeof crewInvite>;
export type CrewInviteState = z.infer<typeof inviteState>;
