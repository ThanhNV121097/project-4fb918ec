import { T, useContent } from "../editable";
import { formatDate, formatPrice } from "../lib/format";
import { clock } from "../lib/clock";
import type { Booking } from "../lib/spa";
import Icon from "./Icon";

/** THE EARLIER VISITS: a table, newest first (the caller sorts). Not drawn when there are none. */
export default function AccountPastBookings({ past, nameOf, whoOf }: {
  past: readonly Booking[];
  nameOf: (id: string) => string;
  whoOf: (id: string) => string;
}) {
  const label = useContent("pages.account.past");
  if (past.length === 0) return null;
  return (
    <section className="pt-14">
      <T k="pages.account.past" as="h2" className="text-[length:var(--size-h2)] leading-[1.04] text-ink" />
      <table aria-label={label} className="mt-6 w-full text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs uppercase tracking-wider text-ink-soft">
            <th scope="col" className="py-3 pr-4 font-normal"><T k="pages.account.col_when" /></th>
            <th scope="col" className="py-3 pr-4 font-normal"><T k="pages.account.col_what" /></th>
            <th scope="col" className="hidden py-3 pr-4 font-normal md:table-cell"><T k="pages.account.col_who" /></th>
            <th scope="col" className="py-3 pr-4 font-normal"><T k="pages.account.col_status" /></th>
            <th scope="col" className="py-3 text-right font-normal"><T k="pages.account.col_price" /></th>
          </tr>
        </thead>
        <tbody>
          {past.map((b) => (
            <tr key={b.id} data-record={`bookings:${b.id}`} className="border-b border-line align-top">
              <td className="py-3 pr-4 tabular-nums text-ink">{formatDate(b.date, "medium")}<span className="block text-xs text-ink-soft">{clock(b.start)}</span></td>
              <td className="break-words py-3 pr-4 text-ink">{nameOf(b.treatment)}</td>
              <td className="hidden py-3 pr-4 text-ink-soft md:table-cell">{whoOf(b.therapist)}</td>
              <td className="py-3 pr-4"><span className="inline-flex items-center gap-1.5 text-ink"><Icon name={b.status === "completed" || b.status === "confirmed" ? "check" : "close"} size={14} /><T k={`pages.account.status_${b.status ?? "completed"}`} /></span></td>
              <td className="py-3 text-right tabular-nums text-ink">{formatPrice(b.price)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
