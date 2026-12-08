"use client";
import { Button } from "@/components/ui/button";

export default function WorkspaceError({ reset }: { reset: () => void }) {
  return <main id="main-content" className="account-main">
    <h1>We couldn’t load this page</h1>
    <p role="alert">Try again in a moment.</p>
    <Button type="button" onClick={reset}>Try again</Button>
  </main>;
}
