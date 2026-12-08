"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ItineraryRefresh({ trip, showStatus = false, label = "Refresh itinerary" }: { trip: string; showStatus?: boolean; label?: string }) {
  const router = useRouter();
  const [live, setLive] = useState(false);
  const [refreshing, startRefresh] = useTransition();

  useEffect(() => {
    const events = new EventSource(`/api/v1/trips/${trip}/itinerary/events`);
    let connected = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function refresh() {
      clearTimeout(timer);
      timer = setTimeout(() => { if (document.visibilityState === "visible") router.refresh(); }, 200);
    }
    events.addEventListener("itinerary", () => { connected = true; setLive(true); refresh(); });
    events.onerror = () => { connected = false; setLive(false); };
    document.addEventListener("visibilitychange", refresh);
    const fallback = setInterval(() => { if (!connected) refresh(); }, 30_000);
    return () => {
      events.close(); clearTimeout(timer); clearInterval(fallback);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router, trip]);

  return showStatus && <div className="itinerary-sync">
    <span role="status" className="account-description">{live ? "Live updates connected" : "Live updates reconnecting"}</span>
    <Button variant="secondary" disabled={refreshing} onClick={() => startRefresh(() => router.refresh())}>
      <RefreshCw size={16} aria-hidden="true" /> {refreshing ? "Refreshing…" : label}
    </Button>
  </div>;
}
