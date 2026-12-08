"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { token } from "@/contracts/trips";

export function InvitationCodeForm() {
  const router = useRouter();
  const [error, setError] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code") ?? "");
    const result = token.safeParse(code.trim().toLowerCase());
    if (!result.success) {
      setError("Enter the 64-character invitation code from your trip admin.");
      return;
    }
    router.push(`/join/${result.data}`);
  }

  return <form className="account-form" onSubmit={submit}>
    <label>Invitation code
      <input name="code" required autoCapitalize="none" spellCheck={false} onChange={() => setError("")}
        aria-invalid={!!error} aria-describedby={error ? "invitation-code-error" : undefined} />
    </label>
    {error && <p id="invitation-code-error" role="alert">{error}</p>}
    <Button type="submit">Continue</Button>
  </form>;
}
