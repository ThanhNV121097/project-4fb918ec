import bookingRows from "../../data/bookings.json";
import settingRows from "../../data/settings.json";
import therapistRows from "../../data/therapists.json";
import { nextDays, slotsFor } from "../booking";
import { businessNow } from "../format";
import type { Booking, Settings, Therapist } from "../spa";
import type { AvailabilityAnswer } from "../schedule";

/** Stands in for GET /v1/availability?minutes=&days= until the API lands. */
export async function getAvailability(minutes: number, days: number): Promise<AvailabilityAnswer> {
  const now = businessNow();
  const settings = (settingRows as unknown as Settings[])[0];
  const bookings = bookingRows as unknown as Booking[];
  const dates = nextDays(now.day, days);
  return {
    minutes,
    from: now.day,
    days,
    therapists: (therapistRows as unknown as Therapist[]).map((therapist) => ({
      therapist: therapist.id,
      days: dates.map((date) => ({
        date,
        times: slotsFor({ therapist, date, minutes, bookings, settings, now }).map((s) => ({ start: s.start, is_free: s.free })),
      })),
    })),
  };
}
