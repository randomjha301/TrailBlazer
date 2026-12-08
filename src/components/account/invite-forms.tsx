"use client";

import { z } from "zod";
import { uuid } from "@/contracts/trips";
import { MutationForm } from "./mutation-form";

export function AcceptInvite({ path, token }: { path: string; token?: string }) {
  return <MutationForm inline path={path} label="Join trip" payload={(_, key) => ({
    idempotencyKey: key, ...(token ? { token } : {}),
  })} onSaved={(data) => {
    const { tripId } = z.object({ tripId: uuid }).parse(data);
    return `/trips/${tripId}/overview`;
  }} />;
}

export function DeclineInvite({ invite }: { invite: string }) {
  return <MutationForm inline path={`/invitations/${invite}/decline`} label="Decline" />;
}
