import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { getAvailability, hourlyTimes, isOff, toWeek, useWeek, type AvailabilityAnswer } from "../lib/schedule";

const answer: AvailabilityAnswer = {
  minutes: 60,
  from: "2026-12-16",
  days: 2,
  therapists: [
    {
      therapist: "minh-thu",
      days: [
        { date: "2026-12-16", times: [{ start: "13:00", is_free: true }, { start: "13:30", is_free: true }, { start: "14:00", is_free: false }] },
        { date: "2026-12-17", times: [] },
      ],
    },
  ],
};

function answers(status: number, body: unknown) {
  const fetcher = vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

afterEach(() => vi.unstubAllGlobals());

describe("the week", () => {
  it("maps the answer to therapist → day → starts", () => {
    const week = toWeek(answer);
    expect(week["minh-thu"]["2026-12-16"]).toEqual([
      { start: "13:00", free: true },
      { start: "13:30", free: true },
      { start: "14:00", free: false },
    ]);
  });

  it("is off only when the answer holds the day with no time, never when it is unanswered", () => {
    const week = toWeek(answer);
    expect(isOff(week, "minh-thu", "2026-12-17")).toBe(true);
    expect(isOff(week, "minh-thu", "2026-12-16")).toBe(false);
    expect(isOff(week, "minh-thu", "2026-12-30")).toBe(false);
    expect(isOff(week, "nobody", "2026-12-16")).toBe(false);
    expect(isOff({}, "minh-thu", "2026-12-17")).toBe(false);
  });

  it("lists only the starts on the hour", () => {
    expect(hourlyTimes(toWeek(answer), "minh-thu", "2026-12-16").map((s) => s.start)).toEqual(["13:00", "14:00"]);
    expect(hourlyTimes({}, "minh-thu", "2026-12-16")).toEqual([]);
  });
});

describe("asking for the free times", () => {
  it("makes one public request for the whole week at 60 minutes", async () => {
    const fetcher = answers(200, answer);
    expect(await getAvailability(60, 7)).toEqual(answer);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/v1\/availability\?minutes=60&days=7$/);
    expect(init.credentials).toBe("omit");
  });

  it("rejects a refusal, a body that is not JSON, a body with no therapists and a failed request", async () => {
    answers(500, { error: { code: "INTERNAL" } });
    await expect(getAvailability(60, 7)).rejects.toThrow();
    answers(503, { error: { code: "UNAVAILABLE" } });
    await expect(getAvailability(60, 7)).rejects.toThrow();
    answers(200, "<html>");
    await expect(getAvailability(60, 7)).rejects.toThrow();
    answers(200, { minutes: 60 });
    await expect(getAvailability(60, 7)).rejects.toThrow();
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("offline"))));
    await expect(getAvailability(60, 7)).rejects.toThrow();
  });

  it("draws an empty week, with no uncaught error, when the read fails", async () => {
    const fetcher = answers(500, {});
    const { result } = renderHook(() => useWeek());
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    expect(result.current).toEqual({});
  });
});
