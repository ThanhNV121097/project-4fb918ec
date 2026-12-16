import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { T, useContent } from "../editable";
import { usePageMeta } from "../seo";
import { saveRecord, useCollection } from "../data";
import { useSession } from "../lib/session";
import { useDemo } from "../lib/demo";
import { businessNow, formatPrice } from "../lib/format";
import { MAX_LENGTH } from "../lib/forms";
import { anySlots, bookableDays, endTime, nextReference, qualified, slotsFor } from "../lib/booking";
import { initialOf, lengthsOf, priceFor, shortName, type Booking, type Category, type Settings, type Therapist, type Treatment } from "../lib/spa";
import AccentButton from "../components/AccentButton";
import BookingSummary from "../components/BookingSummary";
import Icon from "../components/Icon";
import PageHead from "../components/PageHead";
import { DayPicker, TimePicker } from "../components/SlotPicker";
import { tintOf } from "../components/TreatmentCard";
import VariantPicker from "../components/VariantPicker";
import ProductImage from "../components/ProductImage";

const input = "w-full rounded-[var(--radius-sm)] border border-field bg-surface px-4 py-3 text-ink appearance-none";

/**
 * THE BOOKING PAGE: four steps in the order a guest thinks them — what, who,
 * when, and the guest's own details — with the booking itself filling in at
 * the right as one tile. Every choice lives in the address (?treatment=…
 * &therapist=…&date=…&time=…), so a half-made booking survives a sign-in and
 * is a link somebody can send.
 *
 * Nothing is typed twice: the name and the phone come from the account, the
 * start times are only the ones a therapist is really free for, and a time
 * somebody took while the page was open is refused at the last moment.
 */
export default function Book() {
  usePageMeta("pages.book.title", "pages.book.description");
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const here = useLocation();
  const session = useSession();
  const demo = useDemo();
  const treatments = useCollection<Treatment>("treatments", { where: { status: "live" }, pageSize: 100 }).items;
  const kinds = useCollection<Category>("categories", { pageSize: 12 }).items;
  const team = useCollection<Therapist>("therapists", { pageSize: 50 }).items;
  const taken = useCollection<Booking>("bookings", { pageSize: 1000 });
  const settings = useCollection<Settings>("settings", { pageSize: 1 }).items[0];
  const minWord = useContent("book.minutes");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);

  const patch = (change: Record<string, string>) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(change)) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      return next;
    }, { replace: true });

  // A page being looked at starts on a treatment, so it is never an empty form.
  useEffect(() => {
    if (demo && !params.get("treatment") && treatments[0]) patch({ treatment: treatments[0].id });
  }, [demo, treatments]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (session && !name) setName(session.name);
  }, [session]); // eslint-disable-line react-hooks/exhaustive-deps

  const treatment = treatments.find((t) => t.id === params.get("treatment"));
  const lengths = treatment ? lengthsOf(treatment) : [];
  const wanted = Number(params.get("minutes"));
  const minutes = treatment ? (lengths.find((l) => l.minutes === wanted)?.minutes ?? treatment.minutes) : 0;
  const who = useMemo(() => (treatment ? qualified(treatment, team) : []), [treatment, team]);
  const picked = who.find((p) => p.id === params.get("therapist"));
  const pool = picked ? [picked] : who;
  const now = businessNow();

  const slotsOn = (day: string) =>
    settings && treatment
      ? anySlots({ therapists: pool, date: day, minutes, bookings: taken.items, settings, now })
      : [];
  const days = settings ? bookableDays(settings, now) : [];
  const dayFree = (day: string) => slotsOn(day).some((s) => s.free);
  const firstFree = treatment ? days.find(dayFree) ?? "" : "";
  const asked = params.get("date") ?? "";
  const date = asked && days.includes(asked) && dayFree(asked) ? asked : firstFree;
  const slots = date ? slotsOn(date) : [];
  const askedTime = params.get("time") ?? "";
  const slot = slots.find((s) => s.start === askedTime && s.free);
  const start = slot?.start ?? "";
  const assigned = slot ? team.find((p) => p.id === (picked ? picked.id : slot.therapist)) : undefined;
  const price = treatment ? priceFor(treatment, minutes) : 0;
  const kind = kinds.find((k) => k.id === treatment?.category)?.name;
  const complete = Boolean(treatment && assigned && start && date);
  const next = `${here.pathname}${here.search}`;
  const ready = complete && name.trim().length > 0 && phone.trim().length > 0;

  async function confirm() {
    if (!treatment || !assigned || !settings) return;
    // The last look: somebody may have taken the time while this page was open.
    const fresh = slotsFor({ therapist: assigned, date, minutes, bookings: taken.items, settings, now }).find((s) => s.start === start);
    if (!fresh?.free) {
      setProblem("taken");
      return;
    }
    setSaving(true);
    const saved = await saveRecord("bookings", {
      id: "",
      reference: nextReference(taken.total),
      customer: name.trim(),
      email: session?.email ?? "",
      phone: phone.trim(),
      note: note.trim(),
      treatment: treatment.id,
      minutes,
      therapist: assigned.id,
      date,
      start,
      end: endTime(start, minutes),
      price,
      status: settings.auto_confirm === false ? "pending" : "confirmed",
      placed_at: new Date().toISOString(),
    });
    navigate(`/booking/${saved.id}`);
  }

  const step = (n: number, title: string, done: ReactNode, children: ReactNode) => (
    <li className="grid gap-4 border-t border-line py-8 md:grid-cols-[3.5rem_1fr] md:gap-6 lg:py-10">
      <span className="text-sm tabular-nums text-ink-soft md:pt-2">{String(n).padStart(2, "0")}</span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 className="text-[length:var(--size-h2)] leading-[1.04] text-ink">{title}</h2>
          {done && <p className="min-w-0 break-words text-sm text-ink-soft">{done}</p>}
        </div>
        <div className="mt-6">{children}</div>
      </div>
    </li>
  );

  return (
    <div className="pb-8">
      <PageHead k="pages.book.heading" aside={<T k="pages.book.aside" />} />
      <div className="grid gap-10 lg:grid-cols-[1fr_24rem] lg:gap-16 xl:grid-cols-[1fr_26rem]">
        <ol className="min-w-0">
          {step(1, useContent("pages.book.step_treatment"), treatment && <span className="tabular-nums">{treatment.name}, {minutes} {minWord}</span>, (
            <div className="flex flex-col gap-8">
              {kinds.map((k) => {
                const list = treatments.filter((t) => t.category === k.id);
                if (list.length === 0) return null;
                return (
                  <fieldset key={k.id}>
                    <legend className="mb-3 text-xs uppercase tracking-wider text-ink-soft">{k.name}</legend>
                    <div role="radiogroup" aria-label={k.name} className="grid gap-2 md:grid-cols-2">
                      {list.map((t) => {
                        const on = t.id === treatment?.id;
                        return (
                          <button key={t.id} type="button" role="radio" aria-checked={on} data-testid={`pick-${t.id}`}
                            onClick={() => patch({ treatment: t.id, minutes: "", time: "" })}
                            className={`flex items-center gap-3 rounded-[var(--radius-sm)] border p-2 text-left transition-colors ${on ? "border-ink bg-surface" : "border-line hover:border-ink"}`}>
                            <span className={`block w-12 shrink-0 rounded-[var(--radius-sm)] ${tintOf(t.id)} [--product-ground:transparent]`}>
                              <ProductImage src={t.image} alt="" aspect="4/5" className="rounded-[var(--radius-sm)]" sizes="48px" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="line-clamp-2 block break-words text-sm font-medium text-ink">{t.name}</span>
                              <span className="block text-xs text-ink-soft"><span className="tabular-nums">{lengthsOf(t).map((l) => l.minutes).join(" / ")}</span> {minWord}</span>
                            </span>
                            <span className="shrink-0 text-sm tabular-nums text-ink">{formatPrice(t.price)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                );
              })}
              {treatment && lengths.length > 1 && (
                <VariantPicker label={<T k="pages.book.length" />} value={String(minutes)} onChange={(v) => patch({ minutes: v, time: "" })}
                  options={lengths.map((l) => ({ value: String(l.minutes), label: <span className="tabular-nums">{l.minutes} {minWord} · {formatPrice(l.price)}</span> }))} />
              )}
            </div>
          ))}

          {step(2, useContent("pages.book.step_therapist"), treatment && (assigned ? shortName(assigned.name) : picked ? shortName(picked.name) : <T k="pages.book.any" />), (
            !treatment ? <T k="pages.book.first_treatment" as="p" className="text-sm text-ink-soft" /> : (
              <div role="radiogroup" aria-label="Therapist" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                <Person on={!picked} onPick={() => patch({ therapist: "", time: "" })} testid="who-any" tint="bg-[var(--accent-soft)]"
                  letter={<Icon name="people" size={20} />} name={<T k="pages.book.any" />} role={<T k="pages.book.any_line" />} />
                {who.map((p) => (
                  <Person key={p.id} on={p.id === picked?.id} onPick={() => patch({ therapist: p.id, time: "" })} testid={`who-${p.id}`} tint={tintOf(p.id)}
                    letter={<span className="font-display text-2xl font-medium">{initialOf(p.name)}</span>} name={shortName(p.name)} role={p.role ?? ""} />
                ))}
              </div>
            )
          ))}

          {step(3, useContent("pages.book.step_time"), date && start && <span className="tabular-nums">{date} · {start}</span>, (
            !treatment ? <T k="pages.book.first_treatment" as="p" className="text-sm text-ink-soft" /> : (
              <div className="flex flex-col gap-6">
                <DayPicker days={days} free={dayFree} value={date} onChange={(d) => patch({ date: d, time: "" })} />
                {date ? (
                  <TimePicker slots={slots} value={start} onChange={(tm) => patch({ date, time: tm })} />
                ) : (
                  <T k="pages.book.no_days" as="p" className="text-sm text-ink" />
                )}
              </div>
            )
          ))}

          {step(4, useContent("pages.book.step_you"), null, (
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
                <input id="guest-name" name="name" autoComplete="name" required maxLength={MAX_LENGTH.name} value={name} onChange={(e) => setName(e.target.value)} className={input} /></label>
              <label className="flex flex-col gap-2 text-sm"><T k="pages.book.phone" className="text-ink-soft" />
                <input id="guest-phone" name="phone" type="tel" autoComplete="tel" required maxLength={MAX_LENGTH.phone ?? 30} value={phone} onChange={(e) => setPhone(e.target.value)} className={input} /></label>
              <label className="flex flex-col gap-2 text-sm"><T k="pages.book.note" className="text-ink-soft" />
                <textarea id="guest-note" name="note" rows={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className={input} /></label>
            </div>
          ))}
        </ol>

        <aside className="lg:sticky lg:top-6 lg:self-start" aria-label="Your booking">
          <BookingSummary treatment={treatment} kind={kind} minutes={minutes || 60} therapist={assigned ? shortName(assigned.name) : picked ? shortName(picked.name) : treatment ? useAny() : undefined}
            date={date || undefined} start={start || undefined} price={treatment ? price : undefined}>
            {problem && <T k="pages.book.taken" as="p" className="mb-3 rounded bg-surface px-4 py-3 text-sm text-ink" />}
            {session ? (
              <AccentButton magnetic testid="confirm-booking" disabled={!ready || saving} onClick={() => void confirm()}>
                <Icon name="check" size={16} /><T k={saving ? "pages.book.saving" : "pages.book.confirm"} />
              </AccentButton>
            ) : (
              <AccentButton to={`/sign-in?next=${encodeURIComponent(next)}`} testid="confirm-booking">
                <Icon name="login" size={16} /><T k="pages.book.confirm_sign_in" />
              </AccentButton>
            )}
            {session && !ready && <T k={complete ? "pages.book.need_you" : "pages.book.need_time"} as="p" className="mt-3 text-xs text-ink-soft" />}
            <p className="mt-3 text-xs text-ink-soft"><T k="pages.book.cancel_before" /> <span className="tabular-nums">{settings?.cancel_hours ?? 4}</span> <T k="pages.book.cancel_hours" /></p>
          </BookingSummary>
        </aside>
      </div>
    </div>
  );
}

function useAny(): ReactNode {
  return <T k="pages.book.any" />;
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
