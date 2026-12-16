import { formatDate, formatTime } from "./format";
import { dayKey } from "./booking";

/** A start time held as "14:30", written the site's way. */
export function clock(time: string): string {
  const [h, m] = time.split(":").map((n) => Number(n));
  return formatTime(new Date(2000, 0, 1, h || 0, m || 0));
}

const SHORT: Record<string, string> = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };

/** A day cut into what a calendar cell shows: Sat, 19, Dec. */
export function dayParts(iso: string): { weekday: string; day: string; month: string } {
  return {
    weekday: SHORT[dayKey(iso)] ?? "",
    day: String(Number(iso.slice(8, 10))),
    month: formatDate(iso, "medium").split(" ")[1] ?? "",
  };
}
