import { afterEach, describe, expect, it, vi } from "vitest";
import { submitBooking, type Guest } from "../lib/make-a-booking-bookings-free-times-and-confirmatio";
import type { Choice } from "../lib/selection";
import type { Session } from "../lib/session";
import type { Therapist, Treatment } from "../lib/spa";

const treatment: Treatment = { id: "f", name: "Facial", category: "facial", minutes: 60, price: 500000 };
const therapist: Therapist = { id: "a", name: "A", categories: ["facial"] };
const choice = { treatment, minutes: 60, who: [therapist], days: [], date: "2026-12-17", slots: [], start: "14:00", assigned: therapist, price: 500000, free: () => true } as Choice;
const guest: Guest = { name: " Linh ", phone: " 0905 000 000 ", note: " hello " };
const customer: Session = { email: "l@example.com", name: "Linh", role: "customer" };

function answers(status: number, body: unknown = {}) {
  const fetcher = vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

afterEach(() => vi.unstubAllGlobals());

describe("making the booking", () => {
  it("sends the eight fields a guest chooses and nothing the server owns", async () => {
    const fetcher = answers(201, { id: "bk-1001" });
    const out = await submitBooking({ choice, guest, session: customer });
    expect(out).toEqual({ kind: "saved", id: "bk-1001" });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/v1\/bookings$/);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({
      treatment: "f", minutes: 60, therapist: "a", date: "2026-12-17", start: "14:00", customer: "Linh", phone: "0905 000 000", note: "hello",
    });
  });

  it("reads each answer of the server as one outcome", async () => {
    answers(409);
    expect(await submitBooking({ choice, guest, session: customer })).toEqual({ kind: "taken" });
    answers(429);
    expect(await submitBooking({ choice, guest, session: customer })).toEqual({ kind: "too_many" });
    for (const status of [400, 401, 403, 422, 500, 503]) {
      answers(status);
      expect(await submitBooking({ choice, guest, session: customer })).toEqual({ kind: "failed" });
    }
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
    expect(await submitBooking({ choice, guest, session: customer })).toEqual({ kind: "failed" });
  });

  it("sends nothing for a signed-out guest, an admin or a choice that is not whole", async () => {
    const fetcher = answers(201, { id: "bk-1" });
    expect(await submitBooking({ choice, guest, session: null })).toEqual({ kind: "failed" });
    expect(await submitBooking({ choice, guest, session: { ...customer, role: "admin" } })).toEqual({ kind: "failed" });
    expect(await submitBooking({ choice: { ...choice, assigned: undefined }, guest, session: customer })).toEqual({ kind: "failed" });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
