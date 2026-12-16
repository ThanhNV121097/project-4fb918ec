import { collections, saveRecord } from "../../data";
import { minutesUntil } from "../booking";
import { businessNow } from "../format";
import type { Booking, Settings } from "../spa";

/**
 * THE MOCK OF THE ACCOUNT'S BOOKINGS. One module, deleted when the API lands.
 * It answers as GET /v1/bookings, GET /v1/bookings/{id} and
 * POST /v1/bookings/{id}/cancel will (docs/architecture/services.md 3.5.4,
 * 3.7): the server matches on the session, so `email` stands in for the
 * session here and disappears from every call in the backend step.
 */
export const PAGE_LIMIT = 50;

export interface BookingsPage {
  items: Booking[];
  total: number;
  page: number;
  limit: number;
}

/** An error answer: its HTTP status (0 when the server cannot be reached) and code. */
export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

function mine(email: string): Booking[] {
  const who = email.toLowerCase();
  return (collections().bookings as unknown as Booking[] ?? []).filter((b) => (b.email ?? "").toLowerCase() === who);
}

function reachable() {
  if (typeof navigator !== "undefined" && navigator.onLine === false) throw new ApiError(0, "UNAVAILABLE");
}

export async function listBookingsPage(email: string, page: number): Promise<BookingsPage> {
  reachable();
  const all = mine(email).sort((a, b) => `${b.date} ${b.start}`.localeCompare(`${a.date} ${a.start}`));
  const items = all.slice((page - 1) * PAGE_LIMIT, page * PAGE_LIMIT);
  return { items, total: all.length, page, limit: PAGE_LIMIT };
}

export async function getBooking(email: string, id: string): Promise<Booking> {
  reachable();
  const found = mine(email).find((b) => b.id === id);
  if (!found) throw new ApiError(404, "NOT_FOUND");
  return found;
}

export async function cancelBooking(email: string, id: string): Promise<Booking> {
  const found = await getBooking(email, id);
  if (found.status !== "pending" && found.status !== "confirmed") throw new ApiError(409, "NOT_LIVE");
  const settings = (collections().settings as unknown as Settings[] ?? [])[0];
  if (settings && minutesUntil(found.date, found.start, businessNow()) < settings.cancel_hours * 60) {
    throw new ApiError(409, "CUTOFF_PASSED");
  }
  return (await saveRecord("bookings", { ...found, status: "cancelled" })) as unknown as Booking;
}
