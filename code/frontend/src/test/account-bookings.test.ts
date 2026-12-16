import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { bookAgain, isComing, mayCancel, useMyBookings } from "../lib/my-bookings";
import { ApiError, cancelBooking, getBooking, listBookingsPage } from "../lib/your-account-your-bookings-and-cancelling";
import type { Booking, Treatment } from "../lib/spa";

vi.mock("../lib/session", () => ({ signOut: vi.fn() }));

const envelope = (code: string, detail?: string) => ({ error: { code, message: "x", details: detail ? [{ code: detail }] : [] } });

function booking(i: number, over: Partial<Booking> = {}): Booking {
  return { id: `bk-${1000 + i}`, customer: "Linh", treatment: "f", minutes: 60, therapist: "a", date: "2026-12-20", start: "10:00", status: "confirmed", ...over };
}

type Reply = [number, unknown];

function stub(reply: (url: string, init: RequestInit) => Reply | Promise<never>) {
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    const [status, body] = await reply(url, init);
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

afterEach(() => vi.unstubAllGlobals());

describe("the account's requests", () => {
  it("asks for one page of the caller's bookings, newest first, with the session", async () => {
    const fetcher = stub(() => [200, { items: [booking(1)], total: 1, page: 2, limit: 100 }]);
    const got = await listBookingsPage(2);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/v1\/bookings\?sort=-date&page=2&limit=100$/);
    expect(init.credentials).toBe("include");
    expect(got.items).toHaveLength(1);
  });

  it("cancels with a POST that carries no body and no content type", async () => {
    const fetcher = stub(() => [200, booking(1, { status: "cancelled" })]);
    const got = await cancelBooking("bk-1001");
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/v1\/bookings\/bk-1001\/cancel$/);
    expect(init.method).toBe("POST");
    expect(init.body).toBeUndefined();
    expect(Object.keys(init.headers as Record<string, string>).map((k) => k.toLowerCase())).not.toContain("content-type");
    expect(got.status).toBe("cancelled");
  });

  it("reads the rule that refused a 409, and the code of any other refusal", async () => {
    stub(() => [409, envelope("CONFLICT", "CUTOFF_PASSED")]);
    await expect(cancelBooking("bk-1")).rejects.toMatchObject({ status: 409, code: "CUTOFF_PASSED" });
    stub(() => [409, envelope("CONFLICT", "NOT_LIVE")]);
    await expect(cancelBooking("bk-1")).rejects.toMatchObject({ status: 409, code: "NOT_LIVE" });
    stub(() => [404, envelope("NOT_FOUND")]);
    await expect(getBooking("bk-1")).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    stub(() => [500, envelope("INTERNAL")]);
    await expect(cancelBooking("bk-1")).rejects.toMatchObject({ status: 500, code: "INTERNAL" });
  });

  it("calls a server that cannot be reached UNAVAILABLE", async () => {
    stub(() => [503, envelope("UNAVAILABLE")]);
    await expect(cancelBooking("bk-1")).rejects.toMatchObject({ status: 0, code: "UNAVAILABLE" });
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
    await expect(cancelBooking("bk-1")).rejects.toBeInstanceOf(ApiError);
    await expect(listBookingsPage(1)).rejects.toMatchObject({ status: 0, code: "UNAVAILABLE" });
  });
});

describe("the account's rules", () => {
  const now = { day: "2026-12-16", time: "10:00" };

  it("counts a waiting or confirmed booking that has not started as coming up", () => {
    expect(isComing({ status: "pending", date: "2026-12-16", start: "10:00" }, now)).toBe(true);
    expect(isComing({ status: "confirmed", date: "2026-12-15", start: "15:00" }, now)).toBe(false);
    expect(isComing({ status: "cancelled", date: "2026-12-20", start: "10:00" }, now)).toBe(false);
  });

  it("lets a booking be cancelled exactly at the cut-off and not a minute later", () => {
    expect(mayCancel({ status: "confirmed", date: "2026-12-16", start: "14:00" }, 4, now)).toBe(true);
    expect(mayCancel({ status: "confirmed", date: "2026-12-16", start: "13:59" }, 4, now)).toBe(false);
    expect(mayCancel({ status: "pending", date: "2026-12-19", start: "10:00" }, 4, now)).toBe(true);
  });

  it("offers up to four treatments, the most booked first", () => {
    const menu = ["a", "b", "c", "d", "e"].map((id) => ({ id, name: id, category: "x", minutes: 60, price: 1, status: "live" }) as Treatment);
    const mine = [booking(1, { treatment: "c" }), booking(2, { treatment: "c" }), booking(3, { treatment: "b" }), booking(4, { treatment: "a", status: "cancelled" })];
    expect(bookAgain(menu, mine).map((t) => t.id)).toEqual(["c", "b", "a", "d"]);
  });
});

describe("reading and cancelling through the hook", () => {
  it("reads page after page until every booking is held", async () => {
    const fetcher = stub((url) => {
      const page = Number(new URL(url, "http://x").searchParams.get("page"));
      const items = Array.from({ length: page === 1 ? 100 : 30 }, (_, i) => booking((page - 1) * 100 + i));
      return [200, { items, total: 130, page, limit: 100 }];
    });
    const { result } = renderHook(() => useMyBookings("linh@example.com"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.items).toHaveLength(130);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("reads nothing for an owner of null", async () => {
    const fetcher = stub(() => [200, { items: [], total: 0, page: 1, limit: 100 }]);
    const { result } = renderHook(() => useMyBookings(null));
    expect(result.current.loading).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("moves a cancelled booking to cancelled", async () => {
    stub((url, init) => {
      if (init.method === "POST") return [200, booking(1, { status: "cancelled" })];
      return [200, { items: [booking(1)], total: 1, page: 1, limit: 100 }];
    });
    const { result } = renderHook(() => useMyBookings("linh@example.com"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    let outcome = "";
    await act(async () => {
      outcome = await result.current.cancel("bk-1001");
    });
    expect(outcome).toBe("done");
    expect(result.current.items[0].status).toBe("cancelled");
  });

  it("reads the booking again after a refusal for the cut-off and says it is too late", async () => {
    stub((url, init) => {
      if (init.method === "POST") return [409, envelope("CONFLICT", "CUTOFF_PASSED")];
      if (/bookings\/bk-1001$/.test(url)) return [200, booking(1, { status: "confirmed", start: "11:00" })];
      return [200, { items: [booking(1)], total: 1, page: 1, limit: 100 }];
    });
    const { result } = renderHook(() => useMyBookings("linh@example.com"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    let outcome = "";
    await act(async () => {
      outcome = await result.current.cancel("bk-1001");
    });
    expect(outcome).toBe("late");
    expect(result.current.late.has("bk-1001")).toBe(true);
    expect(result.current.items[0].start).toBe("11:00");
  });

  it("changes nothing when the server cannot be reached", async () => {
    stub((url, init) => {
      if (init.method === "POST") return [503, envelope("UNAVAILABLE")];
      return [200, { items: [booking(1)], total: 1, page: 1, limit: 100 }];
    });
    const { result } = renderHook(() => useMyBookings("linh@example.com"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    let outcome = "";
    await act(async () => {
      outcome = await result.current.cancel("bk-1001");
    });
    expect(outcome).toBe("unreachable");
    expect(result.current.items[0].status).toBe("confirmed");
  });
});
