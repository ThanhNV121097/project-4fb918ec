import { Link, Navigate, useLocation, useParams } from "react-router-dom";
import { T, useContent, useList } from "../editable";
import { usePageMeta } from "../seo";
import { useCollection, useRecord } from "../data";
import { useSession, useSessionReady } from "../lib/session";
import { useBooking } from "../lib/make-a-booking-bookings-free-times-and-confirmatio";
import { useDemo } from "../lib/demo";
import { formatDate } from "../lib/format";
import { clock, dayParts } from "../lib/clock";
import { shortName, type Booking as Record_, type Category, type Settings, type Therapist, type Treatment } from "../lib/spa";
import AccentButton from "../components/AccentButton";
import AfterLaunch from "../components/AfterLaunch";
import { digits } from "../components/ContactDock";
import BookingSummary from "../components/BookingSummary";
import Icon from "../components/Icon";
import MapEmbed from "../components/MapEmbed";
import SocialIcon from "../components/SocialIcon";
import { tintOf } from "../components/TreatmentCard";
import SplitHeading from "../motion/SplitHeading";

/** Where in the four steps a booking is: -1 when it is not on that road at all. */
const STEP: Record<string, number> = { pending: 0, confirmed: 1, completed: 3 };
const line = "flex items-start gap-3 text-sm text-ink";

/**
 * AFTER THE BOOKING: the answer first and largest — you are booked, on this
 * day, at this time — then where it is on its way as one line, then the
 * booking itself as a tile, where to go, who to ask, and what to know before.
 */
export default function Booking() {
  const { id } = useParams();
  const here = useLocation();
  const session = useSession();
  const ready = useSessionReady();
  const demo = useDemo();
  const { booking: b, loading } = useBooking(id, session, demo);
  const { item: t } = useRecord<Treatment>("treatments", b?.treatment);
  const { item: p } = useRecord<Therapist>("therapists", b?.therapist);
  const kinds = useCollection<Category>("categories", { pageSize: 12 }).items;
  usePageMeta("pages.booking.title", "pages.booking.description");
  // On a reload the session is not known yet: wait for it rather than send a signed-in guest to the door.
  if (!session && !demo) return ready ? <Navigate to={`/sign-in?next=${encodeURIComponent(here.pathname)}`} replace /> : null;
  if (loading) return null;
  if (!b) return <Missing />;
  return (
    <div className="pb-8">
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_11rem_24rem] lg:items-end lg:gap-12">
        <Answer b={b} />
        <DayTile date={b.date} tint={tintOf(b.treatment, t?.tint)} />
        <Road status={b.status ?? "confirmed"} />
      </div>
      <section className="mt-12 grid gap-10 lg:grid-cols-[26rem_1fr] lg:gap-16">
        <BookingSummary treatment={t} kind={kinds.find((k) => k.id === t?.category)?.name} minutes={b.minutes} therapist={p ? shortName(p.name) : undefined}
          date={b.date} start={b.start} price={b.price}>
          <Link to="/account" data-testid="manage-booking" className="inline-flex w-full items-center justify-center gap-2 rounded-[var(--radius-sm)] border border-ink px-6 py-3.5 text-xs font-medium uppercase tracking-[0.14em] text-ink hover:bg-ink hover:text-ground">
            <Icon name="bookings" size={16} /><T k="pages.booking.manage" />
          </Link>
        </BookingSummary>
        <Details aftercare={t?.aftercare} />
      </section>
    </div>
  );
}

function Missing() {
  return (
    <div className="flex flex-col items-start gap-6 py-24">
      <T k="pages.booking.missing" as="h1" className="max-w-[16ch] text-[length:var(--size-h1)] leading-[1.02] text-ink" />
      <AccentButton to="/book" className="w-auto"><T k="pages.booking.book" /></AccentButton>
    </div>
  );
}

/** The answer, first and largest. */
function Answer({ b }: { b: Record_ }) {
  const status = b.status ?? "confirmed";
  return (
    <header className="pt-10 lg:pt-14">
      <p className="flex items-center gap-2 text-sm text-ink-soft">
        <Icon name={status === "cancelled" ? "close" : "done"} size={16} />
        <T k="pages.booking.reference" /> <span data-testid="booking-reference" className="tabular-nums text-ink">{b.reference}</span>
      </p>
      <SplitHeading k={`pages.booking.title_${status}`} as="h1" className="mt-4 max-w-[12ch] text-[length:var(--size-h1)] leading-[1.02] text-ink" />
      <p data-testid="booking-when" className="mt-5 text-2xl tabular-nums leading-tight tracking-tight text-ink md:text-3xl">
        {formatDate(b.date, "long")}, {clock(b.start)}–{clock(b.end ?? b.start)}
      </p>
    </header>
  );
}

/** The day as a calendar leaf on the treatment's own tint, set large beside the answer. */
function DayTile({ date, tint }: { date: string; tint: string }) {
  const p = dayParts(date);
  return (
    <div aria-hidden="true" className={`hidden min-h-[10rem] flex-col justify-between rounded p-5 lg:flex ${tint}`}>
      <span className="text-xs uppercase tracking-wider text-ink-soft">{p.weekday} · {p.month}</span>
      <span className="text-[length:var(--size-h1)] font-medium leading-none tabular-nums tracking-tight text-ink">{p.day}</span>
    </div>
  );
}

/** The four steps as one line, with where this booking is now. */
function Road({ status }: { status: string }) {
  const steps = useList<string>("pages.booking.steps");
  const at = STEP[status] ?? -1;
  if (at < 0) return null;
  return (
    <ol data-testid="booking-steps" className="mt-10 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-line pt-5 lg:mt-0 lg:border-t-0 lg:pb-1">
      {steps.map((s, i) => (
        <li key={s} aria-current={i === at ? "step" : undefined} className={`flex items-center gap-3 text-sm ${i <= at ? "text-ink" : "text-ink-soft"}`}>
          <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border text-[11px] tabular-nums ${i < at ? "border-ink bg-ink text-ground" : i === at ? "border-accent bg-accent text-accent-ink" : "border-line"}`}>
            {i < at ? <Icon name="check" size={12} /> : i + 1}
          </span>
          <span className={i === at ? "font-medium" : ""}>{s}</span>
        </li>
      ))}
    </ol>
  );
}

/** Where to go, who to ask, what to know before. */
function Details({ aftercare }: { aftercare?: string }) {
  const address = useContent("contact.address");
  const settings = useCollection<Settings>("settings", { pageSize: 1 }).items[0];
  return (
    <div className="flex min-w-0 flex-col gap-10">
      <div>
        <T k="pages.booking.where" as="h2" className="mb-4 text-[length:var(--size-h2)] leading-[1.04] text-ink" />
        <p className={line}><Icon name="address" size={18} className="mt-0.5 text-ink-soft" />{address}</p>
        <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`} target="_blank" rel="noreferrer"
          className="mt-3 inline-flex items-center gap-2 text-sm text-ink underline underline-offset-4">
          <Icon name="directions" size={16} /><T k="pages.booking.directions" />
        </a>
      </div>
      <div className="grid gap-10 md:grid-cols-2">
        <Ways />
        <div>
          <T k="pages.booking.before" as="h2" className="mb-4 text-xl leading-tight text-ink" />
          <p className="max-w-[44ch] text-sm leading-relaxed text-ink-soft">{aftercare}</p>
          <p className="mt-4 flex items-start gap-3 text-sm text-ink">
            <Icon name="returns" size={18} className="mt-0.5 text-ink-soft" />
            <span><T k="pages.booking.cancel_before" /> <span className="tabular-nums">{settings?.cancel_hours ?? 4}</span> <T k="pages.booking.cancel_hours" /></span>
          </p>
        </div>
      </div>
      <MapEmbed className="h-64" />
      <AfterLaunch className="max-w-[34rem]">
        <div className="flex items-start gap-3 rounded border border-line bg-surface p-4 text-sm text-ink">
          <Icon name="mail" size={18} className="mt-0.5" /><T k="pages.booking.email_line" />
        </div>
      </AfterLaunch>
    </div>
  );
}

function Ways() {
  const phone = useContent("contact.phone");
  const zalo = useContent("contact.zalo");
  const email = useContent("contact.email");
  return (
    <div>
      <T k="pages.booking.ask" as="h2" className="mb-4 text-xl leading-tight text-ink" />
      <ul className="flex flex-col gap-3">
        <li><a href={`tel:${digits(phone)}`} className={line}><Icon name="phone" size={18} className="mt-0.5 text-ink-soft" />{phone}</a></li>
        <li><a href={`https://zalo.me/${digits(zalo)}`} target="_blank" rel="noreferrer" className={line}><SocialIcon network="zalo" size={18} className="mt-0.5 text-ink-soft" />{zalo}</a></li>
        <li><a href={`mailto:${email}`} className={line}><Icon name="mail" size={18} className="mt-0.5 text-ink-soft" />{email}</a></li>
      </ul>
    </div>
  );
}
