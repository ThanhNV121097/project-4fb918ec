import { lengthsOf, type Booking, type Settings, type Therapist, type Treatment } from "./spa";

/**
 * What the booking page works out: which days a therapist works, which start
 * times are free for a length of treatment, whether a booking may still be
 * cancelled. Pure functions of the records and of "now on the business's
 * clock" (businessNow in src/lib/format.ts), so they are tested without a
 * page.
 */
export const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type DayKey = (typeof DAY_KEYS)[number];

/** A booking that still holds its therapist's time. */
const HOLDS_TIME = ["confirmed", "completed", "pending"];

export interface Now {
  /** "2026-12-16" */
  day: string;
  /** "09:48" */
  time: string;
}

/** What the availability read tells about a held time: when and whose therapist, nothing about the guest. */
export type Busy = Pick<Booking, "therapist" | "date" | "start" | "end" | "minutes" | "status">;

export interface Slot {
  start: string;
  free: boolean;
  /** Why a start is not free. */
  reason?: "past" | "taken";
}

export function toMinutes(time: string): number {
  const [h, m] = time.split(":").map((n) => Number(n));
  return (h || 0) * 60 + (m || 0);
}

export function fromMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function endTime(start: string, minutes: number): string {
  return fromMinutes(toMinutes(start) + minutes);
}

function parts(iso: string): [number, number, number] {
  const [y, m, d] = iso.split("-").map((n) => Number(n));
  return [y || 1970, m || 1, d || 1];
}

export function dayKey(iso: string): DayKey {
  const [y, m, d] = parts(iso);
  return DAY_KEYS[new Date(y, m - 1, d).getDay()];
}

export function addDays(iso: string, n: number): string {
  const [y, m, d] = parts(iso);
  const next = new Date(y, m - 1, d + n);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`;
}

/** `count` days from `from`, the first one included. */
export function nextDays(from: string, count: number): string[] {
  return Array.from({ length: Math.max(0, count) }, (_, i) => addDays(from, i));
}

/** Whole minutes from now to a day and a time on the same clock; negative once it is past. */
export function minutesUntil(date: string, start: string, now: Now): number {
  const [y, m, d] = parts(date);
  const [ny, nm, nd] = parts(now.day);
  const days = (Date.UTC(y, m - 1, d) - Date.UTC(ny, nm - 1, nd)) / 86_400_000;
  return days * 1440 + toMinutes(start) - toMinutes(now.time);
}

/** Whether a therapist is at work on a day: in the week, not on leave, not away. */
export function worksOn(t: Therapist, date: string): boolean {
  if (t.status && t.status !== "live") return false;
  if ((t.days_off ?? []).includes(date)) return false;
  return (t.days ?? []).includes(dayKey(date));
}

/** Whether a therapist gives a treatment's kind of care. */
export function doesKind(t: Therapist, category: string): boolean {
  return (t.categories ?? []).includes(category);
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

function endOf(b: Busy): number {
  return b.end ? toMinutes(b.end) : toMinutes(b.start) + (b.minutes || 60);
}

/**
 * Every start time a therapist could begin a treatment of `minutes` on a day,
 * each marked free or not. A start is offered only if the treatment ends
 * inside both the spa's hours and the therapist's shift; it is not free when
 * it is sooner than the lead time allows or when it would crowd another
 * booking, the gap between guests included.
 */
export function slotsFor(args: {
  therapist: Therapist;
  date: string;
  minutes: number;
  bookings: readonly Busy[];
  settings: Settings;
  now: Now;
}): Slot[] {
  const { therapist, date, minutes, bookings, settings, now } = args;
  if (!worksOn(therapist, date)) return [];
  const from = Math.max(toMinutes(settings.open), toMinutes(therapist.shift_start ?? settings.open));
  const to = Math.min(toMinutes(settings.close), toMinutes(therapist.shift_end ?? settings.close));
  const step = settings.slot_step > 0 ? settings.slot_step : 30;
  const gap = settings.buffer_minutes ?? 0;
  const busy = bookings.filter((b) => b.therapist === therapist.id && b.date === date && HOLDS_TIME.includes(b.status ?? "confirmed"));
  const out: Slot[] = [];
  for (let at = from; at + minutes <= to; at += step) {
    const start = fromMinutes(at);
    if (minutesUntil(date, start, now) < settings.lead_minutes) {
      out.push({ start, free: false, reason: "past" });
    } else if (busy.some((b) => overlaps(at - gap, at + minutes + gap, toMinutes(b.start), endOf(b)))) {
      out.push({ start, free: false, reason: "taken" });
    } else {
      out.push({ start, free: true });
    }
  }
  return out;
}

/** Therapists who could give this treatment: its kind of care, and taking bookings. */
export function qualified(treatment: Treatment, therapists: readonly Therapist[]): Therapist[] {
  return therapists.filter((t) => doesKind(t, treatment.category) && (!t.status || t.status === "live"));
}

/**
 * The start times for a day when the guest has not chosen a therapist: a
 * start is free if anybody qualified is free then, and says who would take it.
 */
export function anySlots(args: {
  therapists: readonly Therapist[];
  date: string;
  minutes: number;
  bookings: readonly Busy[];
  settings: Settings;
  now: Now;
}): (Slot & { therapist?: string })[] {
  const { therapists, ...rest } = args;
  const byStart = new Map<string, Slot & { therapist?: string }>();
  for (const t of therapists) {
    for (const s of slotsFor({ therapist: t, ...rest })) {
      const seen = byStart.get(s.start);
      if (!seen || (!seen.free && s.free)) byStart.set(s.start, { ...s, therapist: s.free ? t.id : seen?.therapist });
    }
  }
  return [...byStart.values()].sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
}

/** The days a guest may book: today and as far ahead as the spa allows. */
export function bookableDays(settings: Settings, now: Now): string[] {
  return nextDays(now.day, settings.days_ahead + 1);
}

/** Whether a booking can still be cancelled by the guest. */
export function canCancel(b: Pick<Booking, "status" | "date" | "start">, settings: Settings, now: Now): boolean {
  return b.status === "confirmed" && minutesUntil(b.date, b.start, now) >= settings.cancel_hours * 60;
}

/** A booking that has not happened yet and still holds its time. */
export function isUpcoming(b: Pick<Booking, "status" | "date" | "start">, now: Now): boolean {
  return b.status === "confirmed" && minutesUntil(b.date, b.start, now) >= 0;
}

/** The reference a new booking is given, after the ones already made. */
export function nextReference(existing: number): string {
  return `ST-${1000 + existing + 1}`;
}

/** The longest of a treatment's lengths, for a page that shows the widest case. */
export function longestMinutes(t: Treatment): number {
  return Math.max(...lengthsOf(t).map((l) => l.minutes));
}
