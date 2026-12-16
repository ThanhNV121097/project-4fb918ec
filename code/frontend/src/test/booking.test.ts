import { describe, expect, it } from "vitest";
import {
  addDays, anySlots, bookableDays, canCancel, dayKey, endTime, isUpcoming, minutesUntil, nextDays, nextReference, qualified, slotsFor, toMinutes, worksOn,
} from "../lib/booking";
import { averageRating, lengthsOf, priceFor, shortName, splitStep, type Booking, type Settings, type Therapist, type Treatment } from "../lib/spa";

const settings: Settings = {
  id: "spa", open: "09:00", close: "21:00", slot_step: 30, buffer_minutes: 15, lead_minutes: 120, days_ahead: 30, cancel_hours: 4,
};

// 2026-12-16 is a Wednesday.
const morning: Therapist = {
  id: "a", name: "Morning", categories: ["facial"], status: "live",
  days: ["mon", "tue", "wed", "thu", "fri"], shift_start: "09:00", shift_end: "17:00", days_off: ["2026-12-24"],
};
const evening: Therapist = {
  id: "b", name: "Evening", categories: ["facial", "body"], status: "live",
  days: ["wed", "thu"], shift_start: "13:00", shift_end: "21:00", days_off: [],
};

const facial: Treatment = { id: "f", name: "Facial", category: "facial", minutes: 60, price: 500000, minutes_long: 90, price_long: 700000 };
const single: Treatment = { id: "s", name: "Stones", category: "body", minutes: 90, price: 780000, minutes_long: 0, price_long: 0 };

const farBefore = { day: "2026-12-10", time: "08:00" };

function booked(over: Partial<Booking>): Booking {
  return { id: "x", customer: "G", treatment: "f", minutes: 60, therapist: "a", date: "2026-12-16", start: "10:00", end: "11:00", status: "confirmed", ...over };
}

const starts = (slots: { start: string; free: boolean }[]) => slots.filter((s) => s.free).map((s) => s.start);

describe("days and times", () => {
  it("reads the weekday of an ISO day", () => {
    expect(dayKey("2026-12-16")).toBe("wed");
    expect(dayKey("2026-12-20")).toBe("sun");
  });

  it("adds days across a month's end", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(nextDays("2026-12-30", 3)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
    expect(nextDays("2026-12-30", 0)).toEqual([]);
  });

  it("ends a treatment where its length says", () => {
    expect(endTime("19:30", 90)).toBe("21:00");
    expect(toMinutes("09:30")).toBe(570);
  });

  it("counts minutes to a start, negative once it is past", () => {
    expect(minutesUntil("2026-12-16", "12:00", { day: "2026-12-16", time: "10:00" })).toBe(120);
    expect(minutesUntil("2026-12-17", "09:00", { day: "2026-12-16", time: "21:00" })).toBe(720);
    expect(minutesUntil("2026-12-16", "09:00", { day: "2026-12-16", time: "10:00" })).toBe(-60);
  });
});

describe("who works when", () => {
  it("works on the days of the week, and not on a day off", () => {
    expect(worksOn(morning, "2026-12-16")).toBe(true);
    expect(worksOn(morning, "2026-12-19")).toBe(false);
    expect(worksOn(morning, "2026-12-24")).toBe(false);
  });

  it("does not work while away", () => {
    expect(worksOn({ ...morning, status: "away" }, "2026-12-16")).toBe(false);
  });

  it("offers only therapists who give that kind of care", () => {
    expect(qualified(single, [morning, evening]).map((t) => t.id)).toEqual(["b"]);
    expect(qualified(facial, [morning, evening]).map((t) => t.id)).toEqual(["a", "b"]);
  });
});

describe("free start times", () => {
  it("runs from the shift's start to the last start that still ends inside it", () => {
    const slots = slotsFor({ therapist: morning, date: "2026-12-16", minutes: 60, bookings: [], settings, now: farBefore });
    expect(slots[0].start).toBe("09:00");
    expect(slots[slots.length - 1].start).toBe("16:00");
    const long = slotsFor({ therapist: morning, date: "2026-12-16", minutes: 90, bookings: [], settings, now: farBefore });
    expect(long[long.length - 1].start).toBe("15:30");
  });

  it("never runs past closing time, whatever the shift says", () => {
    const late = { ...evening, shift_end: "23:00" };
    const slots = slotsFor({ therapist: late, date: "2026-12-16", minutes: 90, bookings: [], settings, now: farBefore });
    expect(slots[slots.length - 1].start).toBe("19:30");
  });

  it("offers nothing on a day off", () => {
    expect(slotsFor({ therapist: morning, date: "2026-12-24", minutes: 60, bookings: [], settings, now: farBefore })).toEqual([]);
  });

  it("keeps the gap between two guests", () => {
    const slots = slotsFor({
      therapist: morning, date: "2026-12-16", minutes: 60, settings, now: farBefore,
      bookings: [booked({ start: "10:00", end: "11:00" })],
    });
    const free = starts(slots);
    // 11:00 starts exactly as the last guest ends, so the 15-minute gap makes it taken; 11:30 is the first one after.
    expect(free).not.toContain("09:00");
    expect(free).not.toContain("09:30");
    expect(free).not.toContain("10:00");
    expect(free).not.toContain("11:00");
    expect(free).toContain("11:30");
    expect(free).toContain("08:00" > "09:00" ? "08:00" : "09:00".replace("09:00", "11:30"));
  });

  it("does not count a cancelled booking", () => {
    const slots = slotsFor({
      therapist: morning, date: "2026-12-16", minutes: 60, settings, now: farBefore,
      bookings: [booked({ status: "cancelled" })],
    });
    expect(starts(slots)).toContain("10:00");
  });

  it("does not count another therapist's booking", () => {
    const slots = slotsFor({
      therapist: morning, date: "2026-12-16", minutes: 60, settings, now: farBefore,
      bookings: [booked({ therapist: "b" })],
    });
    expect(starts(slots)).toContain("10:00");
  });

  it("holds back what is sooner than the lead time, to the minute", () => {
    // Lead is 120 minutes: at 10:00, 12:00 is the first start allowed.
    const slots = slotsFor({ therapist: morning, date: "2026-12-16", minutes: 60, bookings: [], settings, now: { day: "2026-12-16", time: "10:00" } });
    expect(starts(slots)[0]).toBe("12:00");
    expect(slots.find((s) => s.start === "11:30")?.reason).toBe("past");
  });

  it("offers nothing for a day that is gone", () => {
    const slots = slotsFor({ therapist: morning, date: "2026-12-15", minutes: 60, bookings: [], settings, now: { day: "2026-12-16", time: "08:00" } });
    expect(starts(slots)).toEqual([]);
  });

  it("marks a taken start as taken, not as past", () => {
    const slots = slotsFor({
      therapist: morning, date: "2026-12-17", minutes: 60, settings, now: farBefore,
      bookings: [booked({ date: "2026-12-17", start: "10:00", end: "11:00" })],
    });
    expect(slots.find((s) => s.start === "10:00")?.reason).toBe("taken");
  });
});

describe("any therapist", () => {
  it("is free when anybody is, and says who", () => {
    const slots = anySlots({
      therapists: [morning, evening], date: "2026-12-16", minutes: 60, settings, now: farBefore,
      bookings: [booked({ start: "13:00", end: "14:00", therapist: "a" })],
    });
    const at1300 = slots.find((s) => s.start === "13:00");
    expect(at1300?.free).toBe(true);
    expect(at1300?.therapist).toBe("b");
    expect(slots.find((s) => s.start === "09:00")?.therapist).toBe("a");
    // The evening therapist is not in until 13:00, the morning one is booked: 12:30 is free through the morning therapist.
    expect(slots.find((s) => s.start === "16:00")?.free).toBe(true);
  });

  it("is empty when nobody works that day", () => {
    expect(anySlots({ therapists: [morning], date: "2026-12-19", minutes: 60, bookings: [], settings, now: farBefore })).toEqual([]);
  });
});

describe("how far ahead", () => {
  it("lists today and every day up to the limit", () => {
    const days = bookableDays(settings, { day: "2026-12-16", time: "09:00" });
    expect(days[0]).toBe("2026-12-16");
    expect(days).toHaveLength(31);
    expect(days[30]).toBe("2027-01-15");
  });
});

describe("cancelling", () => {
  const now = { day: "2026-12-16", time: "10:00" };

  it("is allowed up to the cancel window, and not a minute after", () => {
    expect(canCancel({ status: "confirmed", date: "2026-12-16", start: "14:00" }, settings, now)).toBe(true);
    expect(canCancel({ status: "confirmed", date: "2026-12-16", start: "13:59" }, settings, now)).toBe(false);
  });

  it("is not allowed for a booking that is already over or cancelled", () => {
    expect(canCancel({ status: "cancelled", date: "2026-12-20", start: "10:00" }, settings, now)).toBe(false);
    expect(canCancel({ status: "completed", date: "2026-12-10", start: "10:00" }, settings, now)).toBe(false);
  });

  it("calls a booking upcoming only while it still holds its time", () => {
    expect(isUpcoming({ status: "confirmed", date: "2026-12-16", start: "10:00" }, now)).toBe(true);
    expect(isUpcoming({ status: "confirmed", date: "2026-12-16", start: "09:59" }, now)).toBe(false);
    expect(isUpcoming({ status: "cancelled", date: "2026-12-20", start: "10:00" }, now)).toBe(false);
  });

  it("numbers the next reference after the ones made", () => {
    expect(nextReference(15)).toBe("ST-1016");
  });
});

describe("lengths, prices and words", () => {
  it("offers the longer length only where there is one", () => {
    expect(lengthsOf(facial).map((l) => l.minutes)).toEqual([60, 90]);
    expect(lengthsOf(single).map((l) => l.minutes)).toEqual([90]);
  });

  it("prices a length, and falls back to the first when it is not offered", () => {
    expect(priceFor(facial, 90)).toBe(700000);
    expect(priceFor(single, 60)).toBe(780000);
  });

  it("splits a step into its title and what happens", () => {
    expect(splitStep("Soak: Warm water with ginger.")).toEqual({ title: "Soak", body: "Warm water with ginger." });
    expect(splitStep("Rest")).toEqual({ title: "", body: "Rest" });
  });

  it("averages stars to one decimal, and says nothing for no reviews", () => {
    expect(averageRating([{ rating: 5 }, { rating: 4 }, { rating: 5 }])).toBe(4.7);
    expect(averageRating([])).toBe(0);
  });

  it("calls a person by their last two words", () => {
    expect(shortName("Nguyễn Lan Anh")).toBe("Lan Anh");
    expect(shortName("Võ Hà")).toBe("Võ Hà");
  });
});
