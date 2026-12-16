import { anySlots, bookableDays, endTime, nextReference, qualified, slotsFor, type Now } from "./booking";
import { lengthsOf, priceFor, type Booking, type Settings, type Therapist, type Treatment } from "./spa";

/**
 * What the booking page has worked out from the address and the records: the
 * treatment and its length, who could give it, the day and the start time, and
 * the therapist that time belongs to. Nothing here is state — the address is
 * the state — so a half-made booking is a link, and a choice that stops being
 * valid (a time somebody took, a therapist who does not give that care) simply
 * stops counting.
 */
export interface Choice {
  treatment?: Treatment;
  minutes: number;
  who: Therapist[];
  picked?: Therapist;
  days: string[];
  date: string;
  slots: ReturnType<typeof anySlots>;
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

/** The day asked for if somebody is free on it, else the first day anybody is. */
function pickDay(asked: string | null, days: readonly string[], free: (day: string) => boolean): string {
  if (asked && days.includes(asked) && free(asked)) return asked;
  return days.find(free) ?? "";
}

export function resolve(args: {
  params: URLSearchParams;
  treatments: readonly Treatment[];
  team: readonly Therapist[];
  bookings: readonly Booking[];
  settings?: Settings;
  now: Now;
}): Choice {
  const { params, treatments, team, bookings, settings, now } = args;
  const treatment = treatments.find((t) => t.id === params.get("treatment"));
  const minutes = lengthOf(treatment, Number(params.get("minutes")));
  const who = treatment ? qualified(treatment, [...team]) : [];
  const picked = who.find((p) => p.id === params.get("therapist"));
  const pool = picked ? [picked] : who;
  const slotsOn = (day: string) => (settings && treatment ? anySlots({ therapists: pool, date: day, minutes, bookings, settings, now }) : []);
  const free = (day: string) => slotsOn(day).some((s) => s.free);
  const days = settings ? bookableDays(settings, now) : [];
  const date = pickDay(params.get("date"), days, free);
  const slots = date ? slotsOn(date) : [];
  const slot = slots.find((s) => s.start === params.get("time") && s.free);
  const assigned = slot ? team.find((p) => p.id === (picked?.id ?? slot.therapist)) : undefined;
  return {
    treatment, minutes, who, picked, days, date, slots, free, assigned,
    start: slot?.start ?? "",
    price: treatment ? priceFor(treatment, minutes) : 0,
  };
}

/** The last look before saving: somebody may have taken the time while the page was open. */
export function stillFree(c: Choice, bookings: readonly Booking[], settings: Settings, now: Now): boolean {
  if (!c.assigned) return false;
  const slots = slotsFor({ therapist: c.assigned, date: c.date, minutes: c.minutes, bookings, settings, now });
  return slots.some((s) => s.start === c.start && s.free);
}

/** The record a confirmed choice becomes. `made` is how many bookings there already are. */
export function newBooking(c: Choice, guest: { name: string; email: string; phone: string; note: string }, made: number, settings: Settings) {
  return {
    id: "",
    reference: nextReference(made),
    customer: guest.name.trim(),
    email: guest.email,
    phone: guest.phone.trim(),
    note: guest.note.trim(),
    treatment: c.treatment?.id ?? "",
    minutes: c.minutes,
    therapist: c.assigned?.id ?? "",
    date: c.date,
    start: c.start,
    end: endTime(c.start, c.minutes),
    price: c.price,
    status: settings.auto_confirm === false ? "pending" : "confirmed",
    placed_at: new Date().toISOString(),
  };
}
