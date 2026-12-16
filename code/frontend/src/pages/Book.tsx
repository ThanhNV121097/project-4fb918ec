import { useEffect, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { T, useContent } from "../editable";
import { usePageMeta } from "../seo";
import { useCollection } from "../data";
import { submitBooking, useAvailability, type Guest } from "../lib/make-a-booking-bookings-free-times-and-confirmatio";
import { useSession, type Session } from "../lib/session";
import { useDemo } from "../lib/demo";
import { formatPrice } from "../lib/format";
import { MAX_LENGTH } from "../lib/forms";
import { chosen, resolve, type Choice } from "../lib/selection";
import { initialOf, lengthsOf, shortName, type Category, type Settings, type Therapist, type Treatment } from "../lib/spa";
import AccentButton from "../components/AccentButton";
import BookingSummary from "../components/BookingSummary";
import Icon from "../components/Icon";
import PageHead from "../components/PageHead";
import ProductImage from "../components/ProductImage";
import { DayPicker, TimePicker } from "../components/SlotPicker";
import { tintOf } from "../components/TreatmentCard";
import VariantPicker from "../components/VariantPicker";

const input = "w-full rounded-[var(--radius-sm)] border border-field bg-surface px-4 py-3 text-ink appearance-none";

type Patch = (change: Record<string, string>) => void;
/** Why the last press of the button saved nothing; the words are pages.book.<kind>. */
type Problem = "taken" | "too_many" | "failed" | null;

/** The address as the booking's one piece of state: change some keys, drop the empty ones. */
function usePatch(): [URLSearchParams, Patch] {
  const [params, setParams] = useSearchParams();
  const patch: Patch = (change) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(change)) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      return next;
    }, { replace: true });
  return [params, patch];
}

/** A page being looked at starts on a treatment, so it is never an empty form. */
function useDemoStart(params: URLSearchParams, treatments: readonly Treatment[], patch: Patch) {
  const demo = useDemo();
  const first = treatments[0]?.id;
  const has = params.get("treatment");
  useEffect(() => {
    if (demo && !has && first) patch({ treatment: first });
  }, [demo, has, first]); // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * THE BOOKING PAGE: four steps in the order a guest thinks them — what, who,
 * when, and the guest's own details — with the booking itself filling in at
 * the right as one tile. Every choice lives in the address (?treatment=…
 * &therapist=…&date=…&time=…), so a half-made booking survives a sign-in and
 * is a link somebody can send. src/lib/selection.ts reads the address; nothing
 * is typed twice, and a time somebody took while the page was open is refused
 * at the last moment.
 */
export default function Book() {
  usePageMeta("pages.book.title", "pages.book.description");
  const [params, patch] = usePatch();
  const navigate = useNavigate();
  const here = useLocation();
  const session = useSession();
  const treatments = useCollection<Treatment>("treatments", { where: { status: "live" }, pageSize: 100 }).items;
  const kinds = useCollection<Category>("categories", { pageSize: 12 }).items;
  const team = useCollection<Therapist>("therapists", { pageSize: 50 }).items;
  const settings = useCollection<Settings>("settings", { pageSize: 1 }).items[0];
  const want = chosen(params, treatments);
  const times = useAvailability(want.treatment?.id, want.minutes);
  const [guest, setGuest] = useState<Guest>({ name: session?.name ?? "", phone: "", note: "" });
  const [problem, setProblem] = useState<Problem>(null);
  const [saving, setSaving] = useState(false);
  useDemoStart(params, treatments, patch);
  // A refusal belongs to the choice it refused: change the choice and it goes.
  useEffect(() => {
    setProblem(null);
  }, [here.search]);
  useEffect(() => {
    setGuest((g) => (g.name ? g : { ...g, name: session?.name ?? "" }));
  }, [session]);

  const c = resolve({ params, treatments, team, availability: times.data });
  const next = `${here.pathname}${here.search}`;
  const admin = session?.role === "admin";
  const ready = Boolean(c.assigned && guest.name.trim() && guest.phone.trim());

  async function confirm() {
    if (!c.assigned || admin) return;
    setSaving(true);
    setProblem(null);
    const outcome = await submitBooking({ choice: c, guest, session });
    if (outcome.kind === "saved") {
      navigate(`/booking/${outcome.id}`);
      return;
    }
    setSaving(false);
    setProblem(outcome.kind);
  }

  return (
    <div className="pb-8">
      <PageHead k="pages.book.heading" aside={<T k="pages.book.aside" />} />
      <div className="grid gap-10 lg:grid-cols-[minmax(0,42rem)_24rem] lg:justify-between lg:gap-16 xl:grid-cols-[minmax(0,42rem)_26rem]">
        <ol className="min-w-0">
          <TreatmentStep treatments={treatments} kinds={kinds} c={c} patch={patch} />
          <TherapistStep c={c} patch={patch} />
          <TimeStep c={c} patch={patch} loading={times.loading} />
          <YouStep session={session} next={next} guest={guest} setGuest={setGuest} />
        </ol>
        <aside className="lg:sticky lg:top-6 lg:mt-8 lg:self-start" aria-label="Your booking">
          <BookingSummary treatment={c.treatment} kind={kinds.find((k) => k.id === c.treatment?.category)?.name} minutes={c.minutes || 60}
            therapist={who(c)} date={c.date || undefined} start={c.start || undefined} price={c.treatment ? c.price : undefined}>
            {problem && <div role="alert"><T k={`pages.book.${problem}`} as="p" className="mb-3 rounded bg-surface px-4 py-3 text-sm text-ink" /></div>}
            <Confirm signedIn={Boolean(session)} admin={admin} next={next} ready={ready} saving={saving} complete={Boolean(c.assigned)} onConfirm={() => void confirm()} />
            <p className="mt-3 text-xs text-ink-soft"><T k="pages.book.cancel_before" /> <span className="tabular-nums">{settings?.cancel_hours ?? 4}</span> <T k="pages.book.cancel_hours" /></p>
          </BookingSummary>
        </aside>
      </div>
    </div>
  );
}

/** Who the booking is with, as the summary says it. */
function who(c: Choice): ReactNode {
  const person = c.assigned ?? c.picked;
  if (person) return shortName(person.name);
  return c.treatment ? <T k="pages.book.any" /> : undefined;
}

/** The warm button: confirm when signed in, sign in first when not. */
function Confirm({ signedIn, admin, next, ready, saving, complete, onConfirm }: {
  signedIn: boolean; admin: boolean; next: string; ready: boolean; saving: boolean; complete: boolean; onConfirm: () => void;
}) {
  if (!signedIn) {
    return (
      <AccentButton to={`/sign-in?next=${encodeURIComponent(next)}`} testid="confirm-booking">
        <Icon name="login" size={16} /><T k="pages.book.confirm_sign_in" />
      </AccentButton>
    );
  }
  return (
    <>
      <AccentButton magnetic testid="confirm-booking" disabled={admin || !ready || saving} onClick={onConfirm}>
        <Icon name="check" size={16} /><T k={saving ? "pages.book.saving" : "pages.book.confirm"} />
      </AccentButton>
      {admin && <T k="pages.book.admin_only" as="p" className="mt-3 text-xs text-ink-soft" />}
      {!admin && !ready && <T k={complete ? "pages.book.need_you" : "pages.book.need_time"} as="p" className="mt-3 text-xs text-ink-soft" />}
    </>
  );
}

/** One numbered step: its number, its title, what has been chosen so far, and its controls. */
function StepRow({ n, title, done, children }: { n: number; title: string; done?: ReactNode; children: ReactNode }) {
  return (
    <li className="grid gap-4 border-t border-line py-8 md:grid-cols-[3.5rem_1fr] md:gap-6 lg:py-10">
      <span className="text-sm tabular-nums text-ink-soft md:pt-2">{String(n).padStart(2, "0")}</span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 className="text-[length:var(--size-h2)] leading-[1.04] text-ink">{title}</h2>
          {done ? <p className="min-w-0 break-words text-sm text-ink-soft">{done}</p> : null}
        </div>
        <div className="mt-6">{children}</div>
      </div>
    </li>
  );
}

function TreatmentStep({ treatments, kinds, c, patch }: { treatments: readonly Treatment[]; kinds: readonly Category[]; c: Choice; patch: Patch }) {
  const minWord = useContent("book.minutes");
  const lengths = c.treatment ? lengthsOf(c.treatment) : [];
  return (
    <StepRow n={1} title={useContent("pages.book.step_treatment")} done={c.treatment ? <span className="tabular-nums">{c.treatment.name}, {c.minutes} {minWord}</span> : null}>
      <div className="flex flex-col gap-8">
        {kinds.map((k) => (
          <KindGroup key={k.id} kind={k} list={treatments.filter((t) => t.category === k.id)} chosen={c.treatment?.id} patch={patch} />
        ))}
        {lengths.length > 1 && (
          <VariantPicker label={<T k="pages.book.length" />} value={String(c.minutes)} onChange={(v) => patch({ minutes: v, time: "" })}
            options={lengths.map((l) => ({ value: String(l.minutes), label: <span className="tabular-nums">{l.minutes} {minWord} · {formatPrice(l.price)}</span> }))} />
        )}
      </div>
    </StepRow>
  );
}

function KindGroup({ kind, list, chosen, patch }: { kind: Category; list: readonly Treatment[]; chosen?: string; patch: Patch }) {
  const minWord = useContent("book.minutes");
  if (list.length === 0) return null;
  return (
    <fieldset>
      <legend className="mb-3 text-xs uppercase tracking-wider text-ink-soft">{kind.name}</legend>
      <div role="radiogroup" aria-label={kind.name} className="grid gap-2 md:grid-cols-2">
        {list.map((t) => (
          <button key={t.id} type="button" role="radio" aria-checked={t.id === chosen} data-testid={`pick-${t.id}`} data-record={`treatments:${t.id}`}
            onClick={() => patch(chosen ? { treatment: t.id, minutes: "", time: "" } : { treatment: t.id, minutes: "" })}
            className={`flex items-center gap-3 rounded-[var(--radius-sm)] border p-2 text-left transition-colors ${t.id === chosen ? "border-ink bg-surface" : "border-line hover:border-ink"}`}>
            <span className={`block w-12 shrink-0 rounded-[var(--radius-sm)] ${tintOf(t.id, t.tint)} [--product-ground:transparent]`}>
              <ProductImage src={t.image} alt="" aspect="4/5" className="rounded-[var(--radius-sm)]" sizes="48px" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 block break-words text-sm font-medium text-ink">{t.name}</span>
              <span className="block text-xs text-ink-soft"><span className="tabular-nums">{lengthsOf(t).map((l) => l.minutes).join(" / ")}</span> {minWord}</span>
            </span>
            <span className="shrink-0 text-sm tabular-nums text-ink">{formatPrice(t.price)}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Columns that leave no tile alone on the last row: two for 2, 4 or 8 tiles, three for 3, 5, 6 or 9. */
function columnsOf(tiles: number): string {
  return tiles <= 2 || (tiles % 2 === 0 && tiles % 3 !== 0) ? "sm:grid-cols-2" : "sm:grid-cols-3";
}

function TherapistStep({ c, patch }: { c: Choice; patch: Patch }) {
  const person = c.assigned ?? c.picked;
  return (
    <StepRow n={2} title={useContent("pages.book.step_therapist")} done={c.treatment ? (person ? shortName(person.name) : <T k="pages.book.any" />) : null}>
      {!c.treatment ? <T k="pages.book.first_treatment" as="p" className="text-sm text-ink-soft" /> : (
        <div role="radiogroup" aria-label="Therapist" className={`grid gap-2 ${columnsOf(c.who.length + 1)}`}>
          <Person on={!c.picked} onPick={() => patch({ therapist: "", time: "" })} testid="who-any" tint="bg-[var(--accent-soft)]"
            letter={<Icon name="people" size={20} />} name={<T k="pages.book.any" />} role={<T k="pages.book.any_line" />} />
          {c.who.map((p) => (
            <Person key={p.id} on={p.id === c.picked?.id} onPick={() => patch({ therapist: p.id, time: "" })} testid={`who-${p.id}`} tint={tintOf(p.id)}
              letter={<span className="font-display text-2xl font-medium">{initialOf(p.name)}</span>} name={shortName(p.name)} role={p.role ?? ""} />
          ))}
        </div>
      )}
    </StepRow>
  );
}

function TimeStep({ c, patch, loading }: { c: Choice; patch: Patch; loading: boolean }) {
  return (
    <StepRow n={3} title={useContent("pages.book.step_time")} done={c.date && c.start ? <span className="tabular-nums">{c.date} · {c.start}</span> : null}>
      {!c.treatment ? <T k="pages.book.first_treatment" as="p" className="text-sm text-ink-soft" /> : (
        <div className="flex flex-col gap-6">
          <DayPicker days={c.days} free={c.free} value={c.date} onChange={(d) => patch({ date: d, time: "" })} />
          {c.date ? <TimePicker slots={c.slots} value={c.start} onChange={(tm) => patch({ date: c.date, time: tm })} /> : loading ? null : <T k="pages.book.no_days" as="p" className="text-sm text-ink" />}
        </div>
      )}
    </StepRow>
  );
}

function YouStep({ session, next, guest, setGuest }: { session: Session | null; next: string; guest: Guest; setGuest: Dispatch<SetStateAction<Guest>> }) {
  const set = (key: keyof Guest, value: string) => setGuest((g) => ({ ...g, [key]: value }));
  return (
    <StepRow n={4} title={useContent("pages.book.step_you")}>
      <div className="flex max-w-[34rem] flex-col gap-4">
        {!session && (
          <div className="rounded bg-[var(--accent-soft)] p-5 text-sm text-ink">
            <T k="pages.book.signin_line" as="p" className="leading-relaxed" />
            <p className="mt-4 flex flex-wrap gap-x-6 gap-y-2 font-medium">
              <Link to={`/sign-in?next=${encodeURIComponent(next)}`} data-testid="book-sign-in" className="inline-flex items-center gap-2 underline underline-offset-4"><Icon name="login" size={16} /><T k="pages.book.sign_in" /></Link>
              <Link to={`/register?next=${encodeURIComponent(next)}`} data-testid="book-register" className="inline-flex items-center gap-2 underline underline-offset-4"><Icon name="account" size={16} /><T k="pages.book.register" /></Link>
            </p>
          </div>
        )}
        <label className="flex flex-col gap-2 text-sm"><T k="pages.book.name" className="text-ink-soft" />
          <input id="guest-name" name="name" autoComplete="name" required maxLength={MAX_LENGTH.name} value={guest.name} onChange={(e) => set("name", e.target.value)} className={input} /></label>
        <label className="flex flex-col gap-2 text-sm"><T k="pages.book.phone" className="text-ink-soft" />
          <input id="guest-phone" name="phone" type="tel" autoComplete="tel" required maxLength={MAX_LENGTH.tel} value={guest.phone} onChange={(e) => set("phone", e.target.value)} className={input} /></label>
        <label className="flex flex-col gap-2 text-sm"><T k="pages.book.note" className="text-ink-soft" />
          <textarea id="guest-note" name="note" rows={3} maxLength={300} value={guest.note} onChange={(e) => set("note", e.target.value)} className={input} /></label>
      </div>
    </StepRow>
  );
}

/** One choice of therapist: a tile with their initial, their name and what they do. */
function Person({ on, onPick, testid, tint, letter, name, role }: {
  on: boolean; onPick: () => void; testid: string; tint: string; letter: ReactNode; name: ReactNode; role: ReactNode;
}) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onPick} data-testid={testid}
      className={`flex items-center gap-3 rounded-[var(--radius-sm)] border p-2 text-left transition-colors ${on ? "border-ink bg-surface" : "border-line hover:border-ink"}`}>
      <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-[var(--radius-sm)] text-ink ${tint}`}>{letter}</span>
      <span className="min-w-0">
        <span className="block break-words text-sm font-medium text-ink">{name}</span>
        <span className="line-clamp-2 block break-words text-xs text-ink-soft">{role}</span>
      </span>
    </button>
  );
}
