"use client";

import { useRef, useState, type ComponentProps, type ReactNode, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { apiDataResponse, apiErrorMessage, readApiJson } from "@/contracts/api-response";

type Options = {
  path: string;
  method?: "POST" | "PATCH" | "DELETE";
  label: string;
  children?: ReactNode;
  payload?: (values: FormData, requestId: string) => object;
  onSaved?: (data: unknown) => string | void;
  destination?: string;
  inline?: boolean;
  pendingLabel?: string;
  retryLabel?: string;
  buttonClassName?: string;
  buttonVariant?: ComponentProps<typeof Button>["variant"];
  submitIcon?: ReactNode;
  submitContext?: string;
  beforeSubmit?: ReactNode;
  onRejected?: (status: number) => void;
};

export function MutationForm({ path, method = "POST", label, payload, children, onSaved, destination, inline,
  pendingLabel = "Working…", retryLabel, buttonClassName, buttonVariant, submitIcon, submitContext, beforeSubmit, onRejected }: Options) {
  const router = useRouter();
  const requestIds = useRef(new Map<string, string>());
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setMessage("");
    setSaved(false);
    setPending(true);
    try {
      const values = new FormData(event.currentTarget);
      const candidate = crypto.randomUUID();
      const draft = payload ? payload(values, candidate) : Object.fromEntries(values);
      const usesRequestId = "idempotencyKey" in draft && draft.idempotencyKey === candidate;
      const identity = JSON.stringify([path, method, { ...draft, ...(usesRequestId && { idempotencyKey: null }) }]);
      const key = usesRequestId ? requestIds.current.get(identity) ?? candidate : candidate;
      const body = usesRequestId ? { ...draft, idempotencyKey: key } : draft;
      if (usesRequestId) requestIds.current.set(identity, key);
      const response = await fetch(`/api/v1${path}`, {
        method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const result = await readApiJson(response);
      if (!response.ok) {
        setMessage(apiErrorMessage(result, "Try again."));
        onRejected?.(response.status);
        return;
      }
      const parsed = apiDataResponse.safeParse(result);
      if (!parsed.success) throw new InputError("The server response was incomplete. Refresh and check whether the action completed before retrying.");
      const next = onSaved?.(parsed.data.data) ?? destination;
      requestIds.current.delete(identity);
      setSaved(true);
      if (next) router.push(next);
      else router.refresh();
    } catch (error) {
      setMessage(error instanceof InputError ? error.message : "The request couldn’t finish. Try again.");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const buttonText = pending ? pendingLabel : message && retryLabel ? retryLabel : label;
  const action = <Button type="submit" variant={buttonVariant} className={buttonClassName} disabled={pending}>{submitIcon}{buttonText}
    {submitContext && <span className="sr-only"> {submitContext}</span>}
  </Button>;
  return <form className={inline ? "account-inline" : "account-form"} onSubmit={submit}
    onChange={() => { setMessage(""); setSaved(false); }}>
    {children}
    {beforeSubmit ? <div className="mutation-actions">{beforeSubmit}{action}</div> : action}
    {message && <p role="alert">{message}</p>}
    {saved && !destination && !onSaved && <p role="status">Saved.</p>}
  </form>;
}

export class InputError extends Error {}
