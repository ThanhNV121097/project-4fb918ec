import { useEffect, useState, useSyncExternalStore } from "react";
import { useCollection, useRecord } from "../data";
import type { Choice } from "./selection";
import { ApiError, getJson, send } from "./site-data-from-the-database";
import type { Session } from "./session";
import type { Booking, Settings } from "./spa";

/**
 * The booking story's requests: the free times (GET /v1/availability), the
 * booking itself (POST /v1/bookings) and one booking by id (GET
 * /v1/bookings/{id}). The server decides every rule; this file only asks and
 * turns the answer into what the pages draw.
 */

/** The longest answer GET /v1/availability gives. */
const MAX_DAYS = 62;

/** The answer of POST /v1/bookings, as the page needs it: the 201, or why not. */
export type Outcome = { kind: "saved"; id: string } | { kind: "taken" | "too_many" | "failed" };

export interface Guest {
  name: string;
  phone: string;
  note: string;
}

/** The start times of each therapist for each day: free or not, and nothing about anyone's booking. */
export interface Availability {
  minutes: number;
  /** The first day, "2026-12-16", on the spa's clock. */
  from: string;
  days: number;
  therapists: { therapist: string; days: { date: string; times: { start: string; is_free: boolean }[] }[] }[];
}

/** Moves when a booking was made or refused, so every mounted read asks again. */
let version = 0;
const listeners = new Set<() => void>();

function bump() {
  version += 1;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

interface Read {
  key: string;
  data: Availability | null;
  loading: boolean;
}

/**
 * The free times for a treatment at a length, for every day the spa books.
 * Nothing is asked before a treatment is chosen and the booking rules have
 * arrived. A read that fails leaves what was there and draws as for no times.
 */
export function useAvailability(treatmentId: string | undefined, minutes: number): { data: Availability | null; loading: boolean } {
  const settings = useCollection<Settings>("settings", { pageSize: 1 }).items[0];
  const again = useSyncExternalStore(subscribe, () => version, () => 0);
  const days = settings ? Math.min(settings.days_ahead + 1, MAX_DAYS) : 0;
  const key = treatmentId && minutes && days ? `${treatmentId}|${minutes}|${days}` : "";
  const [state, setState] = useState<Read>({ key: "", data: null, loading: false });

  useEffect(() => {
    if (!key || !treatmentId) return;
    const ctl = new AbortController();
    setState((s) => ({ key, data: s.key === key ? s.data : null, loading: true }));
    const query = new URLSearchParams({ minutes: String(minutes), days: String(days), treatment: treatmentId });
    getJson(`availability?${query.toString()}`, ctl.signal)
      .then((res) => {
        if (ctl.signal.aborted) return;
        const ok = res.status >= 200 && res.status < 300;
        setState((s) => ({ key, data: ok ? (res.body as Availability) : s.key === key ? s.data : null, loading: false }));
      })
      .catch(() => {
        if (ctl.signal.aborted) return;
        setState((s) => ({ key, data: s.key === key ? s.data : null, loading: false }));
      });
    return () => ctl.abort();
  }, [key, treatmentId, minutes, days, again]);

  const current = state.key === key;
  return { data: key && current ? state.data : null, loading: Boolean(key) && (!current || state.loading) };
}

/**
 * Asks the server to make the booking. The body is the eight fields a guest
 * chooses and nothing else: the status, the price, the reference and the email
 * are the server's. A signed-out guest, an admin and a choice that is not
 * complete send nothing.
 */
export async function submitBooking(args: { choice: Choice; guest: Guest; session: Session | null }): Promise<Outcome> {
  const { choice, guest, session } = args;
  if (!session || session.role === "admin" || !choice.treatment || !choice.assigned) return { kind: "failed" };
  try {
    const saved = await send<Booking>("POST", "bookings", {
      treatment: choice.treatment.id,
      minutes: choice.minutes,
      therapist: choice.assigned.id,
      date: choice.date,
      start: choice.start,
      customer: guest.name.trim(),
      phone: guest.phone.trim(),
      note: guest.note.trim(),
    });
    bump();
    return { kind: "saved", id: saved.id };
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) {
      bump();
      return { kind: "taken" };
    }
    return { kind: e instanceof ApiError && e.status === 429 ? "too_many" : "failed" };
  }
}

/**
 * One booking for the person it belongs to or the owner. Who may see it is the
 * server's to say: anybody else's booking and an unknown id both come back as
 * no booking.
 */
export function useBooking(id: string | undefined, session: Session | null, demo: boolean) {
  const { item, loading } = useRecord<Booking>("bookings", session || demo ? id : undefined);
  return { booking: item, loading };
}
