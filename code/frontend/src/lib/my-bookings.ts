import { useCallback, useEffect, useState } from "react";
import { minutesUntil, type Now } from "./booking";
import { signOut } from "./session";
import type { Booking, Treatment } from "./spa";
import { ApiError, cancelBooking, getBooking, listBookingsPage } from "./your-account-your-bookings-and-cancelling";

/** What pressing "Cancel booking" came to. */
export type CancelResult = "done" | "late" | "unreachable";

const LIVE = ["pending", "confirmed"];

/** Still to come: waiting or confirmed, and not yet started. */
export function isComing(b: Pick<Booking, "status" | "date" | "start">, now: Now): boolean {
  return LIVE.includes(b.status ?? "") && minutesUntil(b.date, b.start, now) >= 0;
}

/**
 * May the guest still cancel it online: exactly at the cut-off is allowed. The
 * server judges to the second, so the seconds already gone from the minute
 * `now` names (read off `at`, the instant `now` was taken from) count here too;
 * otherwise the button would show for up to a minute past the cut-off.
 */
export function mayCancel(b: Pick<Booking, "status" | "date" | "start">, cancelHours: number, now: Now, at: Date = new Date()): boolean {
  const elapsed = at.getSeconds() + at.getMilliseconds() / 1000;
  return LIVE.includes(b.status ?? "") && minutesUntil(b.date, b.start, now) * 60 - elapsed >= cancelHours * 3600;
}

/** Up to `max` treatments to book again: the guest's most booked first, then the rest in menu order. */
export function bookAgain(treatments: readonly Treatment[], mine: readonly Booking[], max = 4): Treatment[] {
  const bookable = treatments.filter((t) => t.status !== "draft");
  const counts = new Map<string, number>();
  for (const b of mine) if (b.status !== "cancelled") counts.set(b.treatment, (counts.get(b.treatment) ?? 0) + 1);
  const favourites = bookable.filter((t) => counts.has(t.id)).sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0));
  const rest = bookable.filter((t) => !counts.has(t.id));
  return [...favourites, ...rest].slice(0, max);
}

/**
 * The signed-in customer's own bookings, every page of them, and the one way
 * to cancel. The server answers only the session's account; `owner` is the
 * account's email, used to read again when it changes, and null reads nothing
 * (an admin has no bookings of their own and the list route would answer
 * everyone's). Pass `initial` to start with the first paint's data already there.
 */
export function useMyBookings(owner: string | null, initial?: Booking[]) {
  const [items, setItems] = useState<Booking[]>(initial ?? []);
  const [loading, setLoading] = useState(!initial && owner !== null);
  const [late, setLate] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    if (initial || owner === null) return;
    let live = true;
    (async () => {
      const all: Booking[] = [];
      try {
        for (let page = 1; ; page += 1) {
          const got = await listBookingsPage(page);
          all.push(...got.items);
          if (got.items.length < got.limit || all.length >= got.total) break;
        }
      } catch (err) {
        // A session that ended is a guest: the page's guard sends them to sign in.
        if (err instanceof ApiError && err.status === 401) signOut();
        /* otherwise what was read stays on the page */
      }
      if (live) {
        setItems(all);
        setLoading(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [owner, initial]);

  const replace = useCallback((next: Booking) => setItems((all) => all.map((b) => (b.id === next.id ? next : b))), []);

  const cancel = useCallback(async (id: string): Promise<CancelResult> => {
    try {
      replace(await cancelBooking(id));
      return "done";
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      const code = err instanceof ApiError ? err.code : "UNAVAILABLE";
      // The server could not do it and nothing changed: the question stays open.
      if (code === "UNAVAILABLE" || code === "INTERNAL") return "unreachable";
      if (status === 401) {
        signOut();
        return "unreachable";
      }
      // Any other refusal (NOT_LIVE, a 404) closes the question: the booking is read again and shown as it is now.
      try {
        replace(await getBooking(id));
      } catch {
        setItems((all) => all.filter((b) => b.id !== id));
      }
      if (code === "CUTOFF_PASSED") {
        setLate((s) => new Set(s).add(id));
        return "late";
      }
      return "done";
    }
  }, [replace]);

  return { items, loading, late, cancel };
}
