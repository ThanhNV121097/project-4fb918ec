import { useState } from "react";
import { Link } from "react-router-dom";
import { T, useContent } from "../editable";
import { formatDate, formatPrice } from "../lib/format";
import { clock, dayParts } from "../lib/clock";
import type { CancelResult } from "../lib/my-bookings";
import type { Booking } from "../lib/spa";
import Icon from "./Icon";

const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

/**
 * ONE BOOKING STILL TO COME. Cancelling asks first; the question lives on the
 * card it belongs to. `may` is whether the cut-off still allows it (undefined
 * until the spa's rules are read); `late` is a refusal the server has given.
 */
export default function AccountBookingCard({ booking: b, name, who, tint, may, late, onCancel }: {
  booking: Booking;
  name: string;
  who: string;
  tint: string;
  may: boolean | undefined;
  late: boolean;
  onCancel: (id: string) => Promise<CancelResult>;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const phone = useContent("contact.phone");
  const p = dayParts(b.date);
  const allowed = may === true && !late;
  const tooLate = (may === false || late) && !busy;

  const confirm = async () => {
    setBusy(true);
    setFailed(false);
    const result = await onCancel(b.id);
    setBusy(false);
    if (result === "unreachable") setFailed(true);
    else setAsking(false);
  };

  return (
    <li data-record={`bookings:${b.id}`} data-testid={`booking-${b.id}`} className="rounded bg-surface p-4 md:p-5">
      <div className="grid items-center gap-4 md:grid-cols-[6rem_1fr_auto]">
        <div className={`flex items-baseline gap-2 rounded-[var(--radius-sm)] px-4 py-3 md:flex-col md:items-start md:gap-0 ${tint}`}>
          <span className="text-xs uppercase tracking-wider text-ink-soft">{p.weekday} {p.month}</span>
          <span className="text-4xl font-medium leading-none tabular-nums tracking-tight text-ink">{p.day}</span>
        </div>
        <div className="min-w-0">
          <p className="line-clamp-2 break-words text-lg leading-tight text-ink">{name}</p>
          <p className="mt-1 text-sm tabular-nums text-ink-soft">{clock(b.start)}–{clock(b.end ?? b.start)} · {b.minutes} <T k="pages.account.min" /> · {who}</p>
          <p className="mt-1 text-xs text-ink-soft"><span className="tabular-nums">{b.reference}</span> · <span className="tabular-nums">{formatPrice(b.price)}</span> <T k="pages.account.at_spa" /></p>
        </div>
        <div className="flex flex-wrap items-center gap-3 md:justify-end">
          <Link to={`/booking/${b.id}`} className={`inline-flex items-center gap-1.5 text-sm text-ink underline underline-offset-4 ${focus}`}><T k="pages.account.view" /></Link>
          {allowed ? (
            <button type="button" data-testid={`cancel-${b.id}`} aria-expanded={asking} onClick={() => { setAsking(!asking); setFailed(false); }}
              className={`inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-ink px-4 py-2 text-xs font-medium uppercase tracking-[0.12em] text-ink hover:bg-ink hover:text-ground ${focus}`}>
              <Icon name="close" size={14} /><T k="pages.account.cancel" />
            </button>
          ) : null}
        </div>
      </div>
      {tooLate && (
        <p data-testid={`too-late-${b.id}`} className="mt-3 flex items-start gap-2 border-t border-line pt-3 text-xs text-ink-soft">
          <Icon name="info" size={14} className="mt-0.5" /><span><T k="pages.account.too_late" /> {phone}</span>
        </p>
      )}
      {asking && allowed && (
        <div className="mt-4 border-t border-line pt-4" role="group" aria-label={name}>
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <p className="text-sm text-ink"><T k="pages.account.sure" /> {name}, {formatDate(b.date, "medium")} {clock(b.start)}?</p>
            <div className="flex gap-3">
              <button type="button" disabled={busy} onClick={() => { setAsking(false); setFailed(false); }}
                className={`rounded-[var(--radius-sm)] border border-line px-4 py-2 text-sm hover:border-ink disabled:cursor-not-allowed disabled:opacity-50 ${focus}`}><T k="pages.account.keep" /></button>
              <button type="button" disabled={busy} data-testid={`confirm-cancel-${b.id}`} onClick={() => void confirm()}
                className={`rounded-[var(--radius-sm)] bg-danger px-4 py-2 text-sm text-danger-ink disabled:cursor-not-allowed disabled:opacity-50 ${focus}`}><T k="pages.account.yes_cancel" /></button>
            </div>
          </div>
          {failed && <p role="alert" className="mt-3 text-sm text-danger"><T k="pages.account.cancel_failed" /></p>}
        </div>
      )}
    </li>
  );
}
