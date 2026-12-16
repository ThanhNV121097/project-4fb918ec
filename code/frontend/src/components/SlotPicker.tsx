import { useState } from "react";
import { T } from "../editable";
import type { Slot } from "../lib/booking";
import { clock, dayParts } from "../lib/clock";

const cell = "rounded-[var(--radius-sm)] border text-center transition-colors disabled:cursor-not-allowed disabled:text-ink-soft disabled:line-through disabled:opacity-55";
const on = "border-ink bg-ink text-ground";
const off = "border-line bg-surface text-ink hover:border-ink";

/** The days a guest may pick, two weeks first and the rest behind a button. A
 *  day with nothing free is shown and cannot be chosen: that is information. */
export function DayPicker({ days, free, value, onChange }: {
  days: readonly string[];
  free: (day: string) => boolean;
  value: string;
  onChange: (day: string) => void;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? days : days.slice(0, 14);
  return (
    <div>
      <div role="radiogroup" aria-label="Day" className="grid grid-cols-7 gap-1.5">
        {shown.map((d) => {
          const p = dayParts(d);
          const chosen = d === value;
          return (
            <button key={d} type="button" role="radio" aria-checked={chosen} disabled={!free(d)} onClick={() => onChange(d)} data-testid={`day-${d}`}
              className={`flex flex-col items-center py-2 ${cell} ${chosen ? on : off}`}>
              <span className="text-[10px] uppercase tracking-wider opacity-70">{p.weekday}</span>
              <span className="text-lg font-medium leading-tight tabular-nums">{p.day}</span>
              <span className="text-[10px] opacity-70">{p.month}</span>
            </button>
          );
        })}
      </div>
      {!all && days.length > 14 && (
        <button type="button" onClick={() => setAll(true)} className="mt-3 text-sm text-ink underline underline-offset-4"><T k="book.more_days" /></button>
      )}
    </div>
  );
}

/** The start times of one day: free ones to press, taken ones struck through. */
export function TimePicker({ slots, value, onChange }: { slots: readonly Slot[]; value: string; onChange: (time: string) => void }) {
  const first = slots.find((s) => s.free)?.start;
  return (
    <div role="radiogroup" aria-label="Start time" className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
      {slots.map((s) => {
        const chosen = s.start === value;
        return (
          <button key={s.start} type="button" role="radio" aria-checked={chosen} disabled={!s.free} onClick={() => onChange(s.start)} data-testid={s.start === first ? "first-free-time" : `time-${s.start}`}
            className={`px-2 py-2.5 text-sm tabular-nums ${cell} ${chosen ? on : off}`}>
            {clock(s.start)}
          </button>
        );
      })}
    </div>
  );
}
