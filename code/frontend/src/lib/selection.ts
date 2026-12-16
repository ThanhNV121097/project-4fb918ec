import { nextDays, qualified, toMinutes, type Slot } from "./booking";
import type { Availability } from "./make-a-booking-bookings-free-times-and-confirmatio";
import { lengthsOf, priceFor, type Therapist, type Treatment } from "./spa";

/**
 * What the booking page has worked out from the address and the free times the
 * server answered: the treatment and its length, who could give it, the day
 * and the start time, and the therapist that time belongs to. Nothing here is
 * state — the address is the state — so a half-made booking is a link, and a
 * choice that stops being valid (a time somebody took, a therapist who does
 * not give that care) simply stops counting.
 */
export interface Choice {
  treatment?: Treatment;
  minutes: number;
  who: Therapist[];
  picked?: Therapist;
  days: string[];
  date: string;
  slots: (Slot & { therapist?: string })[];
  start: string;
  assigned?: Therapist;
  price: number;
  /** Whether anybody is free on a day, for the day picker. */
  free: (day: string) => boolean;
}

function lengthOf(t: Treatment | undefined, wanted: number): number {
  if (!t) return 0;
  return lengthsOf(t).find((l) => l.minutes === wanted)?.minutes ?? t.minutes;
}

/** The treatment and the length the address asks for, which is what the free times are asked for. */
export function chosen(params: URLSearchParams, treatments: readonly Treatment[]): { treatment?: Treatment; minutes: number } {
  const treatment = treatments.find((t) => t.id === params.get("treatment"));
  return { treatment, minutes: lengthOf(treatment, Number(params.get("minutes"))) };
}

/** The day asked for if somebody is free on it, else the first day anybody is. */
function pickDay(asked: string | null, days: readonly string[], free: (day: string) => boolean): string {
  if (asked && days.includes(asked) && free(asked)) return asked;
  return days.find(free) ?? "";
}

export function resolve(args: {
  params: URLSearchParams;
  treatments: readonly Treatment[];
  team: readonly Therapist[];
  availability: Availability | null;
}): Choice {
  const { params, treatments, team, availability } = args;
  const { treatment, minutes } = chosen(params, treatments);
  const who = treatment ? qualified(treatment, [...team]) : [];
  const picked = who.find((p) => p.id === params.get("therapist"));
  const pool = new Set((picked ? [picked] : who).map((p) => p.id));
  const columns = (availability?.therapists ?? []).filter((c) => pool.has(c.therapist));

  /** Every start of a day that somebody of the pool offers; free if any of them is, and the first of them who is takes it. */
  const slotsOn = (day: string): Choice["slots"] => {
    const byStart = new Map<string, Choice["slots"][number]>();
    for (const column of columns) {
      for (const t of column.days.find((d) => d.date === day)?.times ?? []) {
        if (!byStart.get(t.start)?.free) {
          byStart.set(t.start, t.is_free ? { start: t.start, free: true, therapist: column.therapist } : { start: t.start, free: false, reason: "taken" });
        }
      }
    }
    return [...byStart.values()].sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
  };
  const free = (day: string) => slotsOn(day).some((s) => s.free);
  const days = availability ? nextDays(availability.from, availability.days) : [];
  const date = pickDay(params.get("date"), days, free);
  const slots = date ? slotsOn(date) : [];
  const slot = slots.find((s) => s.start === params.get("time") && s.free);
  const assigned = slot ? team.find((p) => p.id === slot.therapist) : undefined;
  return {
    treatment, minutes, who, picked, days, date, slots, free, assigned,
    start: slot?.start ?? "",
    price: treatment ? priceFor(treatment, minutes) : 0,
  };
}
