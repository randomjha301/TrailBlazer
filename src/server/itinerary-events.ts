import type { Database } from "./supabase";
import { ServiceError, unwrap } from "./trip-service";

export async function itineraryEvents(db: Database, trip: string, signal: AbortSignal) {
  const visible = unwrap(await db.from("trips").select("id").eq("id", trip).maybeSingle());
  if (!visible) throw new ServiceError(404);
  // The already verified request keeps its authenticated session on the server.
  // The browser receives only empty invalidation events and never the Supabase token.
  const { data, error } = await db.auth.getSession();
  if (error || !data.session) throw new ServiceError(401);
  await db.realtime.setAuth(data.session.access_token);
  const encoder = new TextEncoder();
  const channel = db.channel(`itinerary:${trip}`);
  let cleanup: ((closeStream: boolean) => void) | undefined;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      function send(message: string) {
        if (!closed) controller.enqueue(encoder.encode(message));
      }
      const heartbeat = setInterval(() => send(": heartbeat\n\n"), 10_000);
      const expiry = setTimeout(disconnect, 40_000);
      function disconnect() { stop(true); }
      function stop(closeStream: boolean) {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        clearTimeout(expiry);
        signal.removeEventListener("abort", disconnect);
        void db.removeChannel(channel).catch(() => {});
        if (closeStream) controller.close();
      }
      cleanup = stop;
      if (signal.aborted) { disconnect(); return; }
      signal.addEventListener("abort", disconnect, { once: true });
      send("retry: 5000\n\n");
      channel.on("postgres_changes", { event: "UPDATE", schema: "public", table: "trips", filter: `id=eq.${trip}` }, () => {
        send("event: itinerary\ndata: changed\n\n");
      }).subscribe((status) => {
        if (status === "SUBSCRIBED") send("event: itinerary\ndata: ready\n\n");
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") disconnect();
      });
    },
    cancel() { cleanup?.(false); },
  });
  return new Response(stream, { headers: {
    "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "private, no-store, no-transform",
    "X-Accel-Buffering": "no", "Referrer-Policy": "no-referrer",
  } });
}
