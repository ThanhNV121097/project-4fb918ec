import { useCallback, useEffect, useState } from "react";
import { minutesUntil, type Now } from "./booking";
import type { Booking, Treatment } from "./spa";
import { ApiError, cancelBooking, getBooking, listBookingsPage } from "./mock/your-account-your-bookings-and-cancelling";

/** What pressing "Cancel booking" came to. */
export type CancelResult = "done" | "late" | "unreachable";

const LIVE = ["pending", "confirmed"];

/** Still to come: waiting or confirmed, and not yet started. */
export function isComing(b: Pick<Booking, "status" | "date" | "start">, now: Now): boolean {
  return LIVE.includes(b.status ?? "") && minutesUntil(b.date, b.start, now) >= 0;
}

/** May the guest still cancel it online: exactly at the cut-off is allowed. */
export function mayCancel(b: Pick<Booking, "status" | "date" | "start">, cancelHours: number, now: Now): boolean {
  return LIVE.includes(b.status ?? "") && minutesUntil(b.date, b.start, now) >= cancelHours * 60;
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
 * The signed-in guest's own bookings, every page of them, and the one way to
 * cancel. Pass `initial` to start with the first paint's data already there.
 */
export function useMyBookings(email: string, initial?: Booking[]) {
  const [items, setItems] = useState<Booking[]>(initial ?? []);
  const [loading, setLoading] = useState(!initial);
  const [late, setLate] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    if (initial) return;
    let live = true;
    (async () => {
      const all: Booking[] = [];
      try {
        for (let page = 1; ; page += 1) {
          const got = await listBookingsPage(email, page);
          all.push(...got.items);
          if (got.items.length < got.limit) break;
        }
      } catch {
        /* what was read stays on the page */
      }
      if (live) {
        setItems(all);
        setLoading(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [email, initial]);

  const replace = useCallback((next: Booking) => setItems((all) => all.map((b) => (b.id === next.id ? next : b))), []);

  const cancel = useCallback(async (id: string): Promise<CancelResult> => {
    try {
      replace(await cancelBooking(email, id));
      return "done";
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "UNAVAILABLE";
      if (code === "UNAVAILABLE") return "unreachable";
      // Refused for a reason the page did not know: read the booking again.
      try {
        replace(await getBooking(email, id));
      } catch {
        setItems((all) => all.filter((b) => b.id !== id));
      }
      if (code === "CUTOFF_PASSED") {
        setLate((s) => new Set(s).add(id));
        return "late";
      }
      return "done";
    }
  }, [email, replace]);

  return { items, loading, late, cancel };
}
