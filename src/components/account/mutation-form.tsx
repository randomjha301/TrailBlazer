"use client";

import { useRef, useState, type ReactNode, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

type Options = {
  path: string;
  method?: "POST" | "PATCH";
  label: string;
  children?: ReactNode;
  payload?: (values: FormData, requestId: string) => object;
  onSaved?: (data: unknown) => string | void;
  destination?: string;
  inline?: boolean;
};

export function MutationForm({ path, method = "POST", label, payload, children, onSaved, destination, inline }: Options) {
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

  return <form className={inline ? "account-inline" : "account-form"} onSubmit={submit}
    onChange={() => { if (!busy.current) requestId.current = null; setMessage(""); setSaved(false); }}>
    {children}
    <Button type="submit" disabled={pending}>{pending ? "Working…" : label}</Button>
    {message && <p role="alert">{message}</p>}
    {saved && !destination && !onSaved && <p role="status">Saved.</p>}
  </form>;
}

export class InputError extends Error {}
