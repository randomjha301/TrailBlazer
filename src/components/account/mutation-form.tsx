"use client";

import { useRef, useState, type ComponentProps, type ReactNode, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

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
  const requestId = useRef<string | null>(null);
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
      requestId.current ??= crypto.randomUUID();
      const values = new FormData(event.currentTarget);
      const body = payload ? payload(values, requestId.current) : Object.fromEntries(values);
      const response = await fetch(`/api/v1${path}`, {
        method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) {
        const errors = result.error?.fieldErrors;
        const detail = errors && Object.values(errors).flat().find((value) => typeof value === "string");
        setMessage(typeof detail === "string" ? detail : result.error?.message ?? "Try again.");
        onRejected?.(response.status);
        return;
      }
      requestId.current = null;
      setSaved(true);
      const next = onSaved?.(result.data) ?? destination;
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
    onChange={() => { if (!busy.current) requestId.current = null; setMessage(""); setSaved(false); }}>
    {children}
    {beforeSubmit ? <div className="mutation-actions">{beforeSubmit}{action}</div> : action}
    {message && <p role="alert">{message}</p>}
    {saved && !destination && !onSaved && <p role="status">Saved.</p>}
  </form>;
}

export class InputError extends Error {}
