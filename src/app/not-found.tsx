import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/shared/wordmark";
import { referenceUrl } from "@/components/trips/reference-data";

export default function NotFound() {
  return (
    <main id="main-content" tabIndex={-1} className="not-found">
      <Wordmark />
      <h1>Trip page not found</h1>
      <Button asChild><Link href={referenceUrl}>Open the sample trip</Link></Button>
    </main>
  );
}
