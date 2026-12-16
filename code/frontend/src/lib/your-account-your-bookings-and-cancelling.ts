import { ApiError as Refusal, getJson, send } from "./site-data-from-the-database";
import type { Booking } from "./spa";

/**
 * The account's requests: the signed-in customer's own bookings (GET
 * /v1/bookings, which the server holds to the session's account), one booking
 * (GET /v1/bookings/{id}) and the cancel (POST /v1/bookings/{id}/cancel, no
 * body). The server decides every rule; nothing here names whose bookings to
 * read, because the cookie does.
 */

/** The most a page of the list holds; the server holds it there. */
export const PAGE_LIMIT = 100;

const TIMEOUT_MS = 15_000;

export interface BookingsPage {
  items: Booking[];
  total: number;
  page: number;
  limit: number;
}

/**
 * A refused request as the page reads it: the HTTP status (0 when the server
 * could not be reached) and a code. A 409 carries the rule that refused it
 * (NOT_LIVE, CUTOFF_PASSED); any other status carries the envelope's code.
 */
export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

function refused(e: unknown): ApiError {
  if (e instanceof Refusal) {
    if (e.status === 409) return new ApiError(409, e.details[0]?.code ?? e.code);
    if (e.status === 502 || e.status === 503 || e.status === 504) return new ApiError(0, "UNAVAILABLE");
    return new ApiError(e.status, e.code);
  }
  return new ApiError(0, "UNAVAILABLE");
}

export async function listBookingsPage(page: number): Promise<BookingsPage> {
  const query = new URLSearchParams({ sort: "-date", page: String(page), limit: String(PAGE_LIMIT) });
  let res;
  try {
    res = await getJson(`bookings?${query.toString()}`, AbortSignal.timeout(TIMEOUT_MS));
  } catch (e) {
    throw refused(e);
  }
  if (res.status < 200 || res.status >= 300) throw refused(new Refusal(res.status, res.body));
  const body = (res.body ?? {}) as Partial<BookingsPage>;
  const items = Array.isArray(body.items) ? body.items : [];
  return { items, total: body.total ?? items.length, page: body.page ?? page, limit: body.limit ?? PAGE_LIMIT };
}

export async function getBooking(id: string): Promise<Booking> {
  let res;
  try {
    res = await getJson(`bookings/${encodeURIComponent(id)}`, AbortSignal.timeout(TIMEOUT_MS));
  } catch (e) {
    throw refused(e);
  }
  if (res.status < 200 || res.status >= 300) throw refused(new Refusal(res.status, res.body));
  return res.body as Booking;
}

/** Cancels one booking: no body, no Content-Type. Answers the booking as it now is. */
export async function cancelBooking(id: string): Promise<Booking> {
  try {
    return await send<Booking>("POST", `bookings/${encodeURIComponent(id)}/cancel`);
  } catch (e) {
    throw refused(e);
  }
}
