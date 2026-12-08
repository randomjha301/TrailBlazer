import { notFound } from "next/navigation";
import { uuid } from "@/contracts/trips";
import { requireAccount } from "./session";
import { getTrip, ServiceError } from "./trip-service";

export async function tripForPage(id: string, section: string) {
  if (!uuid.safeParse(id).success) notFound();
  const current = await requireAccount(`/trips/${id}/${section}`);
  try {
    return { ...current, trip: await getTrip(current.db, current.id, id) };
  } catch (error) {
    if (error instanceof ServiceError && error.status === 404) notFound();
    throw error;
  }
}
