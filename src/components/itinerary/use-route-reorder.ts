"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { z } from "zod";
import type { Itinerary } from "@/contracts/itinerary";
import { dropNeighbors } from "./itinerary-view";
import type { StopGap } from "./itinerary-editor";

const failure = z.object({ error: z.object({ message: z.string() }) });
type Drag = { id: string; pointerId: number; revision: number; startX: number; startY: number; x: number; y: number; active: boolean };

export function useRouteReorder(trip: string, itinerary: Itinerary, list: RefObject<HTMLOListElement | null>) {
  const router = useRouter();
  const drag = useRef<Drag | null>(null);
  const frame = useRef(0);
  const saving = useRef(false);
  const [pending, setPending] = useState(false);
  const [dragging, setDragging] = useState<string>();
  const [boundary, setBoundary] = useState<number>();
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  function targetAt(x: number, y: number) {
    const container = list.current;
    const bounds = container?.getBoundingClientRect();
    if (!container || !bounds || x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return undefined;
    const cards = Array.from(container.querySelectorAll<HTMLElement>("[data-journey-card]"));
    const next = cards.findIndex((element) => {
      const rect = element.getBoundingClientRect();
      return y < rect.top + rect.height / 2;
    });
    return next < 0 ? cards.length : next;
  }

  function track() {
    const current = drag.current;
    if (!current?.active) return;
    const y = current.y;
    if (y < 56) window.scrollBy({ top: -12, behavior: "instant" });
    else if (y > window.innerHeight - 56) window.scrollBy({ top: 12, behavior: "instant" });
    setBoundary(targetAt(current.x, y));
    frame.current = requestAnimationFrame(track);
  }

  function start(id: string, event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || !event.isPrimary || saving.current || drag.current || !itinerary.canEdit) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id, pointerId: event.pointerId, revision: itinerary.routeVersion, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, active: false };
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    current.x = event.clientX; current.y = event.clientY;
    if (!current.active && Math.hypot(current.x - current.startX, current.y - current.startY) >= 6) {
      current.active = true;
      setDragging(current.id);
      track();
    }
  }

  function cancel() {
    drag.current = null;
    cancelAnimationFrame(frame.current);
    setDragging(undefined);
    setBoundary(undefined);
  }

  async function reorder(id: string, gap: StopGap, version = itinerary.routeVersion) {
    if (saving.current || !itinerary.canEdit) return;
    if (version !== itinerary.routeVersion) {
      setNotice({ text: "The route changed during your move. Try again with the updated route.", error: true });
      router.refresh();
      return;
    }
    saving.current = true;
    setPending(true);
    setNotice(undefined);
    try {
      const response = await fetch(`/api/v1/trips/${trip}/route/reorder`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...gap, stopId: id, expectedRouteVersion: version, idempotencyKey: crypto.randomUUID() }),
      });
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => null);
        setNotice({ error: true, text: response.status === 409
          ? "Someone changed the route before this move was saved. The latest route is loading. Review it before trying again."
          : failure.safeParse(body).data?.error.message ?? "The stop could not be moved. Try again." });
        if (response.status === 409) router.refresh();
        return;
      }
      const ordered = itinerary.stops.filter((stop) => stop.id !== id).map((stop) => stop.id);
      ordered.splice(gap.afterStopId ? ordered.indexOf(gap.afterStopId) + 1 : 0, 0, id);
      const existing = new Set(itinerary.segments.map((leg) => `${leg.fromStopId}/${leg.toStopId}`));
      const names = new Map(itinerary.stops.map((stop) => [stop.id, stop.name]));
      const newLegs = ordered.slice(1).flatMap((stop, index) => existing.has(`${ordered[index]}/${stop}`)
        ? [] : [`${names.get(ordered[index])} → ${names.get(stop)}`]);
      setNotice({ text: newLegs.length ? `Stop moved. Set travel modes for ${newLegs.join("; ")}.` : "Stop moved." });
      router.refresh();
    } catch {
      setNotice({ error: true, text: "The move could not be confirmed. Review the latest route before trying again." });
      router.refresh();
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  function drop(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const index = current.active ? targetAt(event.clientX, event.clientY) : undefined;
    cancel();
    if (index === undefined) return;
    if (current.revision !== itinerary.routeVersion) {
      setNotice({ text: "The route changed during your move. Try again with the updated route.", error: true });
      router.refresh();
      return;
    }
    const gap = dropNeighbors(itinerary.stops, current.id, index);
    if (gap) void reorder(current.id, gap, current.revision);
  }

  return { pending, dragging, boundary, notice, start, move, cancel, drop, reorder };
}
