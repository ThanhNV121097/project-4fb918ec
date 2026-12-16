import { Link, useSearchParams } from "react-router-dom";
import { T, useContent } from "../editable";
import { usePageMeta } from "../seo";
import { useCollection } from "../data";
import { businessNow, formatDate } from "../lib/format";
import { nextDays, slotsFor, toMinutes, worksOn } from "../lib/booking";
import { clock, dayParts } from "../lib/clock";
import { shortName, type Booking, type Settings, type Therapist } from "../lib/spa";
import Icon from "../components/Icon";
import PageHead from "../components/PageHead";
import { tintOf } from "../components/TreatmentCard";
import { initialOf } from "../lib/spa";

/**
 * THIS WEEK: who works on which day, as a grid of the next seven days, and
 * under it the day you pick — each therapist's hours as a row of start times
 * you can press. It is the programme and the way into the booking at once.
 */
export default function Schedule() {
  usePageMeta("pages.schedule.title", "pages.schedule.description");
  const [params, setParams] = useSearchParams();
  const team = useCollection<Therapist>("therapists", { pageSize: 50 }).items;
  const bookings = useCollection<Booking>("bookings", { pageSize: 1000 }).items;
  const settings = useCollection<Settings>("settings", { pageSize: 1 }).items[0];
  const off = useContent("pages.schedule.off");
  const weekLabel = useContent("pages.schedule.week");
  const now = businessNow();
  const days = nextDays(now.day, 7);
  const asked = params.get("day") ?? "";
  const day = days.includes(asked) ? asked : days[0];
  const pick = (d: string) => setParams((p) => { const n = new URLSearchParams(p); n.set("day", d); return n; }, { replace: true });
  const hours = (p: Therapist) => `${clock(p.shift_start ?? "09:00")}–${clock(p.shift_end ?? "21:00")}`;
  return (
    <div className="pb-8">
      <PageHead k="pages.schedule.heading" aside={<T k="pages.schedule.aside" />} />

      <T k="pages.schedule.lead" as="p" className="mt-6 max-w-[56ch] text-[0.9375rem] leading-relaxed text-ink" />

      <section className="pt-6">
        <div role="radiogroup" aria-label="Day" className="grid grid-cols-7 gap-1.5 md:gap-2">
          {days.map((d) => {
            const p = dayParts(d);
            const on = d === day;
            return (
              <button key={d} type="button" role="radio" aria-checked={on} onClick={() => pick(d)} data-testid={`week-${d}`}
                className={`flex flex-col items-center rounded-[var(--radius-sm)] border py-3 transition-colors ${on ? "border-ink bg-ink text-ground" : "border-line bg-surface text-ink hover:border-ink"}`}>
                <span className="text-[10px] uppercase tracking-wider opacity-70">{p.weekday}</span>
                <span className="text-2xl font-medium leading-tight tabular-nums">{p.day}</span>
                <span className="text-[10px] opacity-70">{p.month}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* The week at a glance, from 768px. */}
      <section className="mt-10 hidden md:block">
        <table data-testid="week-table" aria-label={weekLabel} className="w-full table-fixed text-sm">
          <thead>
            <tr className="text-left text-[0.8125rem] uppercase tracking-wider text-ink-soft">
              <th scope="col" className="w-[20%] py-3 pr-4 font-normal"><T k="pages.schedule.col_who" /></th>
              {days.map((d) => <th key={d} scope="col" className={`py-3 pr-3 font-normal ${d === day ? "text-ink" : ""}`}>{dayParts(d).weekday} <span className="tabular-nums">{dayParts(d).day}</span></th>)}
            </tr>
          </thead>
          <tbody>
            {team.map((p) => (
              <tr key={p.id} data-record={`therapists:${p.id}`} className="border-t border-line align-top">
                <th scope="row" className="py-3 pr-4 text-left font-normal text-ink">
                  <span className="flex items-center gap-3">
                    <span aria-hidden="true" className={`grid h-11 w-11 shrink-0 place-items-center rounded-[var(--radius-sm)] font-display text-xl font-medium text-ink ${tintOf(p.id)}`}>{initialOf(p.name)}</span>
                    <span className="min-w-0 break-words">{shortName(p.name)}<span className="block text-[0.8125rem] text-ink-soft">{p.role}</span></span>
                  </span>
                </th>
                {days.map((d) => (
                  <td key={d} className={`py-3 pr-3 text-[0.8125rem] tabular-nums ${d === day ? "bg-[var(--tint-3)]/60" : ""} ${worksOn(p, d) ? "text-ink" : "text-ink-soft"}`}>
                    {worksOn(p, d) ? hours(p).replace("–", " – ") : off}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="mt-14">
        <h2 className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-line pb-4 text-[length:var(--size-h2)] leading-[1.04] text-ink">
          <span data-testid="schedule-day">{formatDate(day, "long")}</span>
          <T k="pages.schedule.free_line" as="span" className="text-sm text-ink-soft" />
        </h2>
        <ul className="mt-6 flex flex-col">
          {team.map((p) => {
            const works = worksOn(p, day);
            const hourly = settings && works
              ? slotsFor({ therapist: p, date: day, minutes: 60, bookings, settings, now }).filter((s) => toMinutes(s.start) % 60 === 0)
              : [];
            return (
              <li key={p.id} data-record={`therapists:${p.id}`} className="grid gap-4 border-b border-line py-5 md:grid-cols-[16rem_1fr] md:items-center">
                <div className="flex items-center gap-4">
                  <span aria-hidden="true" className={`grid h-14 w-14 shrink-0 place-items-center rounded-[var(--radius-sm)] font-display text-3xl font-medium text-ink ${tintOf(p.id)}`}>{initialOf(p.name)}</span>
                  <div className="min-w-0">
                    <p className="break-words text-lg leading-tight text-ink">{shortName(p.name)}</p>
                    <p className="text-[0.8125rem] tabular-nums text-ink-soft">{works ? hours(p) : off}</p>
                  </div>
                </div>
                {works ? (
                  <div className="flex flex-wrap gap-2">
                    {hourly.map((s) => s.free ? (
                      <Link key={s.start} to={`/book?therapist=${p.id}&date=${day}&time=${s.start}`} data-testid={`free-${p.id}-${s.start}`}
                        className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-line bg-surface px-3 py-2 text-sm tabular-nums text-ink hover:border-ink hover:bg-ink hover:text-ground">
                        {clock(s.start)}
                      </Link>
                    ) : (
                      <span key={s.start} className="rounded-[var(--radius-sm)] border border-line px-3 py-2 text-sm tabular-nums text-ink-soft line-through opacity-60">{clock(s.start)}</span>
                    ))}
                  </div>
                ) : (
                  <p className="flex items-center gap-2 text-sm text-ink-soft"><Icon name="info" size={14} /><T k="pages.schedule.day_off" /></p>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
