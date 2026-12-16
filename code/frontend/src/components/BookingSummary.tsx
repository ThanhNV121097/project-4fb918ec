import type { ReactNode } from "react";
import { T } from "../editable";
import { formatDate, formatPrice } from "../lib/format";
import { clock } from "../lib/clock";
import { endTime } from "../lib/booking";
import type { Treatment } from "../lib/spa";
import Icon from "./Icon";
import ProductImage from "./ProductImage";
import { tintOf } from "./TreatmentCard";

/**
 * A booking as one tile: the treatment on its tint, then the lines a guest
 * checks — when, with whom, how long — and the price, the largest figure on
 * it. The booking page shows it filling in; the confirmation shows it done.
 */
export default function BookingSummary({ treatment, kind, minutes, therapist, date, start, price, children, className = "" }: {
  treatment?: Treatment;
  kind?: string;
  minutes: number;
  therapist?: ReactNode;
  date?: string;
  start?: string;
  price?: number;
  children?: ReactNode;
  className?: string;
}) {
  const row = "flex items-start gap-3 border-t border-line py-3 text-sm";
  const missing = <span className="text-ink-soft"><T k="book.not_yet" /></span>;
  return (
    <div data-testid="booking-summary" data-record={treatment ? `treatments:${treatment.id}` : undefined} className={`flex flex-col rounded p-2.5 ${treatment ? tintOf(treatment.id, treatment.tint) : "bg-surface"} ${className}`}>
      {/* Its second picture: the first is the thumbnail in the list the guest chose it from. */}
      {treatment && <ProductImage src={treatment.image_back || treatment.image} alt={treatment.name} aspect="4/3" className="rounded-[var(--radius-sm)]" />}
      <div className="px-2 pb-3 pt-4">
        {treatment ? (
          <>
            <p className="text-xs text-ink-soft">{kind}</p>
            <h2 className="mt-0.5 break-words text-2xl leading-[1.05] text-ink">{treatment.name}</h2>
          </>
        ) : (
          <T k="book.summary_empty" as="p" className="text-lg leading-snug text-ink" />
        )}
        <div className="mt-4">
          <p className={row}><Icon name="date" size={16} className="mt-0.5 text-ink-soft" /><span data-testid="summary-when">{date && start ? <span className="tabular-nums">{formatDate(date, "long")}, {clock(start)}–{clock(endTime(start, minutes))}</span> : missing}</span></p>
          <p className={row}><Icon name="people" size={16} className="mt-0.5 text-ink-soft" /><span data-testid="summary-who">{therapist ?? missing}</span></p>
          <p className={row}><Icon name="hours" size={16} className="mt-0.5 text-ink-soft" /><span className="tabular-nums">{minutes} <T k="book.minutes" /></span></p>
        </div>
        <p className="flex items-end justify-between gap-4 border-t border-ink pt-4">
          <T k="book.total" className="text-xs text-ink-soft" />
          <span data-testid="booking-total" className="text-3xl font-medium leading-none tabular-nums tracking-tight text-ink">{price ? formatPrice(price) : "–"}</span>
        </p>
        <T k="book.pay_note" as="p" className="mt-2 text-xs text-ink-soft" />
      </div>
      {children && <div className="px-2 pb-2">{children}</div>}
    </div>
  );
}
