import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { T, useContent } from "../editable";
import { usePageMeta } from "../seo";
import { saveRecord, useCollection } from "../data";
import { signOut, useSession, useSessionReady } from "../lib/session";
import { useDemo } from "../lib/demo";
import { businessNow, formatDate, formatPrice } from "../lib/format";
import { canCancel, isUpcoming } from "../lib/booking";
import { clock, dayParts } from "../lib/clock";
import { shortName, type Booking, type Settings, type Therapist, type Treatment } from "../lib/spa";
import AccentButton from "../components/AccentButton";
import Grid from "../components/Grid";
import Icon from "../components/Icon";
import SplitHeading from "../motion/SplitHeading";
import TreatmentCard, { tintOf } from "../components/TreatmentCard";

const DEMO_GUEST = "linh.tran@example.com";

/**
 * THE ACCOUNT: who is signed in, the bookings still to come with the way to
 * cancel each of them, and the ones that are behind. Cancelling is allowed
 * until the spa's own cut-off; after it the page says so and gives the phone.
 */
export default function Account() {
  usePageMeta("pages.account.title", "pages.account.description");
  const session = useSession();
  const ready = useSessionReady();
  const demo = useDemo();
  const all = useCollection<Booking>("bookings", { pageSize: 1000 }).items;
  const treatments = useCollection<Treatment>("treatments", { pageSize: 100 }).items;
  const team = useCollection<Therapist>("therapists", { pageSize: 50 }).items;
  const settings = useCollection<Settings>("settings", { pageSize: 1 }).items[0];
  const [confirming, setConfirming] = useState("");
  const phone = useContent("contact.phone");
  const pastLabel = useContent("pages.account.past");
  const now = businessNow();
  // The server has not said yet who this is: a reload must not send a signed-in customer to sign in.
  if (!session && !demo && !ready) return null;
  if (!session && !demo) return <Navigate to="/sign-in?next=/account" replace />;
  const email = (session?.email ?? DEMO_GUEST).toLowerCase();
  let mine = all.filter((b) => (b.email ?? "").toLowerCase() === email);
  if (mine.length === 0 && demo) mine = all.filter((b) => (b.email ?? "").toLowerCase() === DEMO_GUEST);
  const stamp = (b: Booking) => `${b.date} ${b.start}`;
  const coming = mine.filter((b) => isUpcoming(b, now)).sort((a, b) => stamp(a).localeCompare(stamp(b)));
  const past = mine.filter((b) => !isUpcoming(b, now)).sort((a, b) => stamp(b).localeCompare(stamp(a)));
  const first = (session?.name ?? "Linh Trần").split(" ").slice(-1)[0];
  const nameOf = (id: string) => treatments.find((t) => t.id === id)?.name ?? id;
  const whoOf = (id: string) => shortName(team.find((p) => p.id === id)?.name ?? "");
  const cancel = async (b: Booking) => {
    await saveRecord("bookings", { ...b, status: "cancelled" });
    setConfirming("");
  };
  return (
    <div className="pb-8">
      <header className="flex flex-col gap-6 border-b border-line pb-6 pt-10 md:flex-row md:items-end md:justify-between lg:pt-14">
        <div>
          <p className="text-sm text-ink-soft"><T k="pages.account.hello" /></p>
          <h1 className="mt-2 max-w-[14ch] text-[length:var(--size-h1)] leading-[1.02] text-ink">
            <SplitHeading k="pages.account.heading" as="span" /> <span className="text-ink-soft" data-testid="account-name">{first}.</span>
          </h1>
        </div>
        <div className="flex flex-col gap-3 text-sm md:items-end">
          <p className="flex items-center gap-2 text-ink-soft"><Icon name="mail" size={16} />{session?.email ?? DEMO_GUEST}</p>
          <button type="button" onClick={signOut} data-testid="sign-out" className="inline-flex items-center gap-2 text-ink underline underline-offset-4">
            <Icon name="logout" size={16} /><T k="pages.account.sign_out" />
          </button>
        </div>
      </header>

      <section className="pt-10">
        <h2 className="flex items-baseline gap-3 text-[length:var(--size-h2)] leading-[1.04] text-ink">
          <T k="pages.account.coming" /> <span className="text-base tabular-nums text-ink-soft">{coming.length}</span>
        </h2>
        {coming.length === 0 ? (
          <div className="mt-6 flex flex-col gap-6 rounded bg-[var(--tint-1)] p-8 md:flex-row md:items-center md:justify-between" data-testid="account-empty">
            <div>
              <T k="pages.account.empty_title" as="p" className="max-w-[20ch] text-3xl leading-[1.05] tracking-tight text-ink" />
              <T k="pages.account.empty_line" as="p" className="mt-3 max-w-[44ch] text-sm leading-relaxed text-ink-soft" />
            </div>
            <AccentButton to="/book" magnetic className="md:w-72"><Icon name="date" size={16} /><T k="pages.account.book" /></AccentButton>
          </div>
        ) : (
          <ul className="mt-6 flex flex-col gap-3">
            {coming.map((b) => {
              const p = dayParts(b.date);
              const may = settings ? canCancel(b, settings, now) : false;
              return (
                <li key={b.id} data-record={`bookings:${b.id}`} data-testid={`booking-${b.id}`} className="rounded bg-surface p-4 md:p-5">
                  <div className="grid items-center gap-4 md:grid-cols-[6rem_1fr_auto]">
                    <div className={`flex items-baseline gap-2 rounded-[var(--radius-sm)] px-4 py-3 md:flex-col md:items-start md:gap-0 ${tintOf(b.treatment, treatments.find((t) => t.id === b.treatment)?.tint)}`}>
                      <span className="text-xs uppercase tracking-wider text-ink-soft">{p.weekday} {p.month}</span>
                      <span className="text-4xl font-medium leading-none tabular-nums tracking-tight text-ink">{p.day}</span>
                    </div>
                    <div className="min-w-0">
                      <p className="line-clamp-2 break-words text-lg leading-tight text-ink">{nameOf(b.treatment)}</p>
                      <p className="mt-1 text-sm tabular-nums text-ink-soft">{clock(b.start)}–{clock(b.end ?? b.start)} · {b.minutes} <T k="pages.account.min" /> · {whoOf(b.therapist)}</p>
                      <p className="mt-1 text-xs text-ink-soft"><span className="tabular-nums">{b.reference}</span> · <span className="tabular-nums">{formatPrice(b.price)}</span> <T k="pages.account.at_spa" /></p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 md:justify-end">
                      <Link to={`/booking/${b.id}`} className="inline-flex items-center gap-1.5 text-sm text-ink underline underline-offset-4"><T k="pages.account.view" /></Link>
                      {may ? (
                        <button type="button" data-testid={`cancel-${b.id}`} onClick={() => setConfirming(confirming === b.id ? "" : b.id)}
                          className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-ink px-4 py-2 text-xs font-medium uppercase tracking-[0.12em] text-ink hover:bg-ink hover:text-ground">
                          <Icon name="close" size={14} /><T k="pages.account.cancel" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                  {!may && (
                    <p className="mt-3 flex items-start gap-2 border-t border-line pt-3 text-xs text-ink-soft">
                      <Icon name="info" size={14} className="mt-0.5" /><span><T k="pages.account.too_late" /> {phone}</span>
                    </p>
                  )}
                  {confirming === b.id && (
                    <div className="mt-4 flex flex-col gap-4 border-t border-line pt-4 md:flex-row md:items-center md:justify-between" role="alertdialog" aria-label="Cancel this booking">
                      <p className="text-sm text-ink"><T k="pages.account.sure" /> {nameOf(b.treatment)}, {formatDate(b.date, "medium")} {clock(b.start)}?</p>
                      <div className="flex gap-3">
                        <button type="button" onClick={() => setConfirming("")} className="rounded-[var(--radius-sm)] border border-line px-4 py-2 text-sm hover:border-ink"><T k="pages.account.keep" /></button>
                        <button type="button" data-testid={`confirm-cancel-${b.id}`} onClick={() => void cancel(b)} className="rounded-[var(--radius-sm)] bg-danger px-4 py-2 text-sm text-danger-ink"><T k="pages.account.yes_cancel" /></button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="pt-14">
        <T k="pages.account.again" as="h2" className="mb-6 text-[length:var(--size-h2)] leading-[1.04] text-ink" />
        <Grid max={4}>{treatments.filter((t) => t.popular).slice(0, 4).map((t) => <TreatmentCard key={t.id} treatment={t} />)}</Grid>
      </section>

      {past.length > 0 && (
        <section className="pt-14">
          <T k="pages.account.past" as="h2" className="text-[length:var(--size-h2)] leading-[1.04] text-ink" />
          <table aria-label={pastLabel} className="mt-6 w-full text-sm">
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
                  <td className="py-3 pr-4"><span className="inline-flex items-center gap-1.5 text-ink"><Icon name={b.status === "completed" ? "check" : "close"} size={14} /><T k={`pages.account.status_${b.status ?? "completed"}`} /></span></td>
                  <td className="py-3 text-right tabular-nums text-ink">{formatPrice(b.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
