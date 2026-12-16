import { describe, expect, it } from "vitest";
import { newBooking, resolve, stillFree } from "../lib/selection";
import type { Booking, Settings, Therapist, Treatment } from "../lib/spa";

const settings: Settings = { id: "spa", open: "09:00", close: "21:00", slot_step: 30, buffer_minutes: 15, lead_minutes: 120, days_ahead: 30, cancel_hours: 4 };
const facial: Treatment = { id: "f", name: "Facial", category: "facial", minutes: 60, price: 500000, minutes_long: 90, price_long: 700000 };
const stones: Treatment = { id: "s", name: "Stones", category: "body", minutes: 90, price: 780000 };
const a: Therapist = { id: "a", name: "A", categories: ["facial"], status: "live", days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], shift_start: "09:00", shift_end: "17:00" };
const b: Therapist = { id: "b", name: "B", categories: ["body"], status: "live", days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], shift_start: "13:00", shift_end: "21:00" };
// 2026-12-16 is a Wednesday; at 08:00 the lead time still leaves the whole day.
const now = { day: "2026-12-16", time: "08:00" };

function pick(query: string, bookings: Booking[] = []) {
  return resolve({ params: new URLSearchParams(query), treatments: [facial, stones], team: [a, b], bookings, settings, now });
}

describe("what the address says about a booking", () => {
  it("has nothing chosen without a treatment", () => {
    const c = pick("");
    expect(c.treatment).toBeUndefined();
    expect(c.date).toBe("");
    expect(c.start).toBe("");
    expect(c.price).toBe(0);
  });

  it("starts on the first day anybody is free", () => {
    expect(pick("treatment=f").date).toBe("2026-12-16");
  });

  it("reads the length, and falls back to the first when it is not offered", () => {
    expect(pick("treatment=f&minutes=90").price).toBe(700000);
    expect(pick("treatment=s&minutes=60").minutes).toBe(90);
  });

  it("ignores a therapist who does not give that care", () => {
    const c = pick("treatment=f&therapist=b");
    expect(c.picked).toBeUndefined();
    expect(c.who.map((p) => p.id)).toEqual(["a"]);
  });

  it("assigns the therapist whose time it is when none was chosen", () => {
    const c = pick("treatment=f&date=2026-12-17&time=10:00");
    expect(c.start).toBe("10:00");
    expect(c.assigned?.id).toBe("a");
  });

  it("drops a time that is already taken, and a day with nobody free", () => {
    const taken: Booking = { id: "x", customer: "G", treatment: "f", minutes: 60, therapist: "a", date: "2026-12-17", start: "10:00", end: "11:00", status: "confirmed" };
    expect(pick("treatment=f&date=2026-12-17&time=10:00", [taken]).start).toBe("");
    // Nobody gives facials before 09:00 or after 17:00, so a 21:00 start does not exist.
    expect(pick("treatment=f&date=2026-12-17&time=21:00").start).toBe("");
  });
});

describe("saving it", () => {
  it("refuses a time somebody took while the page was open", () => {
    const c = pick("treatment=f&date=2026-12-17&time=10:00");
    expect(stillFree(c, [], settings, now)).toBe(true);
    const taken: Booking = { id: "x", customer: "G", treatment: "f", minutes: 60, therapist: "a", date: "2026-12-17", start: "10:00", end: "11:00", status: "confirmed" };
    expect(stillFree(c, [taken], settings, now)).toBe(false);
  });

  it("makes a confirmed record that ends where the length says", () => {
    const c = pick("treatment=f&minutes=90&date=2026-12-17&time=10:00");
    const row = newBooking(c, { name: " Linh ", email: "l@example.com", phone: "0905", note: "" }, 15, settings);
    expect(row).toMatchObject({ reference: "ST-1016", customer: "Linh", end: "11:30", price: 700000, status: "confirmed", therapist: "a" });
  });

  it("waits for the owner when the spa does not confirm at once", () => {
    const c = pick("treatment=f&date=2026-12-17&time=10:00");
    expect(newBooking(c, { name: "L", email: "", phone: "1", note: "" }, 0, { ...settings, auto_confirm: false }).status).toBe("pending");
  });
});
