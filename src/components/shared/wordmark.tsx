import Link from "next/link";
import { Route } from "lucide-react";

export function Wordmark() {
  return (
    <Link className="wordmark" href="/" aria-label="TrailBlazer home">
      <span className="wordmark-icon"><Route size={20} aria-hidden="true" /></span>
      <span>TrailBlazer<span className="wordmark-dot">.</span></span>
    </Link>
  );
}
