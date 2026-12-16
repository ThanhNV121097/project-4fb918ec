import { describe, expect, it } from "vitest";
import { chosen, resolve } from "../lib/selection";
import type { Availability } from "../lib/make-a-booking-bookings-free-times-and-confirmatio";
import type { Therapist, Treatment } from "../lib/spa";

const facial: Treatment = { id: "f", name: "Facial", category: "facial", minutes: 60, price: 500000, minutes_long: 90, price_long: 700000 };
const stones: Treatment = { id: "s", name: "Stones", category: "body", minutes: 90, price: 780000 };
const week = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const a: Therapist = { id: "a", name: "A", categories: ["facial"], status: "live", days: week };
const a2: Therapist = { id: "a2", name: "A Two", categories: ["facial"], status: "live", days: week };
const b: Therapist = { id: "b", name: "B", categories: ["body"], status: "live", days: week };

type Times = Record<string, [string, boolean][]>;

/** What GET /v1/availability answers: for each therapist, the starts of each day, free or not. */
function answer(from: string, days: number, who: Record<string, Times>): Availability {
  const dates = Array.from({ length: days }, (_, i) => {
    const d = new Date(Date.UTC(2026, 11, 16 + i));
    return d.toISOString().slice(0, 10);
  });
  return {
    minutes: 60,
    from,
    days,
    therapists: Object.entries(who).map(([therapist, times]) => ({
      therapist,
      days: dates.map((date) => ({ date, times: (times[date] ?? []).map(([start, is_free]) => ({ start, is_free })) })),
    })),
  };
}

const free = answer("2026-12-16", 3, {
  a: { "2026-12-16": [["10:00", false]], "2026-12-17": [["10:00", true], ["10:30", false]] },
  a2: { "2026-12-17": [["10:00", false], ["10:30", false], ["11:00", true]] },
});

function pick(query: string, availability: Availability | null = free) {
  return resolve({ params: new URLSearchParams(query), treatments: [facial, stones], team: [a, a2, b], availability });
}

describe("what the address says about a booking", () => {
  it("has nothing chosen without a treatment", () => {
    const c = pick("");
    expect(c.treatment).toBeUndefined();
    expect(c.date).toBe("");
    expect(c.start).toBe("");
    expect(c.price).toBe(0);
  });

  it("offers no day until the free times have arrived", () => {
    const c = pick("treatment=f", null);
    expect(c.days).toEqual([]);
    expect(c.date).toBe("");
  });

  it("lists the days of the answer and starts on the first day anybody is free", () => {
    const c = pick("treatment=f");
    expect(c.days).toEqual(["2026-12-16", "2026-12-17", "2026-12-18"]);
    expect(c.date).toBe("2026-12-17");
    expect(c.free("2026-12-16")).toBe(false);
    expect(c.free("2026-12-18")).toBe(false);
  });

  it("reads the length from the address, and falls back to the first when it is not offered", () => {
    expect(pick("treatment=f&minutes=90").price).toBe(700000);
    expect(pick("treatment=s&minutes=60").minutes).toBe(90);
    expect(chosen(new URLSearchParams("treatment=f&minutes=90"), [facial])).toEqual({ treatment: facial, minutes: 90 });
  });

  it("ignores a therapist who does not give that care", () => {
    const c = pick("treatment=f&therapist=b");
    expect(c.picked).toBeUndefined();
    expect(c.who.map((p) => p.id)).toEqual(["a", "a2"]);
  });

  it("gives the time to the first therapist who is free then when none was chosen", () => {
    const c = pick("treatment=f&date=2026-12-17&time=10:00");
    expect(c.start).toBe("10:00");
    expect(c.assigned?.id).toBe("a");
    const later = pick("treatment=f&date=2026-12-17&time=11:00");
    expect(later.assigned?.id).toBe("a2");
  });

  it("looks only at the therapist chosen", () => {
    expect(pick("treatment=f&therapist=a2&date=2026-12-17&time=10:00").start).toBe("");
    const c = pick("treatment=f&therapist=a2&date=2026-12-17&time=11:00");
    expect(c.assigned?.id).toBe("a2");
    expect(c.slots.map((s) => s.start)).toEqual(["10:00", "10:30", "11:00"]);
  });

  it("marks a taken time, and drops a time that is taken or not offered", () => {
    expect(pick("treatment=f&date=2026-12-17").slots.find((s) => s.start === "10:30")?.free).toBe(false);
    expect(pick("treatment=f&date=2026-12-17&time=10:30").start).toBe("");
    expect(pick("treatment=f&date=2026-12-17&time=21:00").start).toBe("");
  });
});
