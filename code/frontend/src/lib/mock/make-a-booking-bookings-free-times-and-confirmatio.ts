import { useMemo } from "react";
import { collections, saveRecord, useCollection, useRecord } from "../../data";
import { businessNow } from "../format";
import { newBooking, stillFree, type Choice } from "../selection";
import type { Busy } from "../booking";
import type { Session } from "../session";
import type { Booking, Settings } from "../spa";

/**
 * The one place the booking story reads and writes through. It stands where
 * GET /v1/availability, POST /v1/bookings and GET /v1/bookings/{id} will, so
 * the backend step replaces this file and the pages stay as they are.
 */

const HOUR = 3_600_000;
const PER_HOUR = 20;

/** The answer of POST /v1/bookings, as the page needs it: the 201, or why not. */
export type Outcome = { kind: "saved"; id: string } | { kind: "taken" | "too_many" | "failed" };

export interface Guest {
  name: string;
  phone: string;
  note: string;
}

/** Held times with nobody's name on them: what availability tells the Book page. */
export function useBusy(): Busy[] {
  const { items } = useCollection<Booking>("bookings", { pageSize: 1000 });
  return useMemo(() => items.map(({ therapist, date, start, end, minutes, status }) => ({ therapist, date, start, end, minutes, status })), [items]);
}

/** One booking for the person it belongs to or the owner; anybody else gets what an unknown id gets. */
export function useBooking(id: string | undefined, session: Session | null, demo: boolean) {
  const { item, loading } = useRecord<Booking>("bookings", id);
  const mine = demo || session?.role === "admin" || (Boolean(session) && item?.email === session?.email);
  return { booking: item && mine ? item : undefined, loading };
}

/** What the server would decide: no clash, no more than 20 an hour, status and reference its own. */
export async function submitBooking(args: { choice: Choice; guest: Guest; session: Session | null; settings: Settings }): Promise<Outcome> {
  const { choice, guest, session, settings } = args;
  if (!session || session.role === "admin" || (typeof navigator !== "undefined" && !navigator.onLine)) return { kind: "failed" };
  const rows = (collections().bookings ?? []) as unknown as Booking[];
  const recent = rows.filter((b) => b.email === session.email && Date.now() - Date.parse(b.placed_at ?? "") < HOUR);
  if (recent.length >= PER_HOUR) return { kind: "too_many" };
  if (!stillFree(choice, rows, settings, businessNow())) return { kind: "taken" };
  try {
    const saved = await saveRecord("bookings", newBooking(choice, { ...guest, email: session.email }, rows.length, settings));
    return { kind: "saved", id: saved.id };
  } catch {
    return { kind: "failed" };
  }
}
