import { describe, expect, it } from "vitest";
import { mayCancel } from "../lib/my-bookings";

const booking = { status: "confirmed", date: "2026-12-16", start: "13:02" } as const;
const now = { day: "2026-12-16", time: "09:02" };

describe("mayCancel judges the cut-off to the second, as the server does", () => {
  it("allows exactly at the cut-off", () => {
    expect(mayCancel(booking, 4, now, new Date("2026-12-16T02:02:00.000Z"))).toBe(true);
  });

  it("refuses once a second of the minute has gone", () => {
    expect(mayCancel(booking, 4, now, new Date("2026-12-16T02:02:35.000Z"))).toBe(false);
  });

  it("refuses a booking that is no longer waiting or confirmed", () => {
    expect(mayCancel({ ...booking, status: "cancelled" }, 4, now, new Date("2026-12-16T02:02:00.000Z"))).toBe(false);
  });
});
