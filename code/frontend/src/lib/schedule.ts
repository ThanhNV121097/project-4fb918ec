import { useEffect, useState } from "react";
import { track } from "./first-data";
import { toMinutes } from "./booking";

const apiBase = ((import.meta.env.VITE_API_URL as string | undefined) ?? "/api").replace(/\/+$/, "");

/**
 * THIS WEEK's free times: ONE public answer from GET /v1/availability
 * (minutes=60, days=7, from = the spa's today), holding therapist ids, dates,
 * starts and is_free and nothing else — no booking, no name, no contact. The
 * page never works out free or taken, nor who is off: an empty `times` is off.
 */
export interface AvailabilityAnswer {
  minutes: number;
  from: string;
  days: number;
  therapists: { therapist: string; days: { date: string; times: { start: string; is_free: boolean }[] }[] }[];
}

export interface WeekTime {
  start: string;
  free: boolean;
}

/** therapist id → date → the offered starts of that day. */
export type Week = Record<string, Record<string, WeekTime[]>>;

/**
 * GET /v1/availability for every therapist, with no treatment: an Away one is
 * answered with empty days, which is how the page knows to draw "Off". Public,
 * so no cookie is sent. Anything but a 200 with a `therapists` list rejects.
 */
export async function getAvailability(minutes: number, days: number, signal?: AbortSignal): Promise<AvailabilityAnswer> {
  const res = await fetch(`${apiBase}/v1/availability?minutes=${minutes}&days=${days}`, {
    credentials: "omit",
    headers: { Accept: "application/json" },
    signal,
  });
  if (!res.ok) throw new Error(`availability answered ${res.status}`);
  const body = (await res.json()) as AvailabilityAnswer;
  if (!body || !Array.isArray(body.therapists)) throw new Error("availability answered no therapists");
  return body;
}

export function toWeek(answer: AvailabilityAnswer): Week {
  const week: Week = {};
  for (const t of answer.therapists) {
    week[t.therapist] = {};
    for (const d of t.days) week[t.therapist][d.date] = d.times.map((s) => ({ start: s.start, free: s.is_free }));
  }
  return week;
}

/**
 * The week, read once per page load and never cached (an edit of a shift or a
 * booking shows at the next load). Until it arrives, and when it fails, it is
 * an empty week: the page draws the days and the hours without times.
 */
export function useWeek(): Week {
  const [week, setWeek] = useState<Week>({});
  useEffect(() => {
    let live = true;
    track(getAvailability(60, 7)).then(
      (answer) => { if (live) setWeek(toWeek(answer)); },
      () => { if (live) setWeek({}); },
    );
    return () => {
      live = false;
    };
  }, []);
  return week;
}

/** Off that day: the answer holds the day and offers no time. Unanswered is not off. */
export function isOff(week: Week, therapist: string, date: string): boolean {
  return week[therapist]?.[date]?.length === 0;
}

/** Only the starts on the hour, as the list shows them. */
export function hourlyTimes(week: Week, therapist: string, date: string): WeekTime[] {
  return (week[therapist]?.[date] ?? []).filter((s) => toMinutes(s.start) % 60 === 0);
}
