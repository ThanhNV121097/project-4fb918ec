import { Navigate } from "react-router-dom";
import { T } from "../editable";
import { usePageMeta } from "../seo";
<<<<<<< refs/heads/feature/your-account-your-bookings-and-cancelling-ui
import { useCollection } from "../data";
import { signOut, useSession } from "../lib/session";
=======
import { saveRecord, useCollection } from "../data";
import { signOut, useSession, useSessionReady } from "../lib/session";
>>>>>>> refs/heads/main
import { useDemo } from "../lib/demo";
import { businessNow } from "../lib/format";
import { bookAgain, isComing, mayCancel, useMyBookings } from "../lib/my-bookings";
import { shortName, type Booking, type Settings, type Therapist, type Treatment } from "../lib/spa";
import AccentButton from "../components/AccentButton";
import AccountBookingCard from "../components/AccountBookingCard";
import AccountPastBookings from "../components/AccountPastBookings";
import Grid from "../components/Grid";
import Icon from "../components/Icon";
import SplitHeading from "../motion/SplitHeading";
import TreatmentCard, { tintOf } from "../components/TreatmentCard";

const DEMO_GUEST = { email: "linh.tran@example.com", name: "Linh Trần" };

/**
 * THE ACCOUNT: who is signed in, the bookings still to come with the way to
 * cancel each of them, and the ones that are behind. A guest is sent to sign
 * in; nothing is read for one.
 */
export default function Account({ initial }: { initial?: Booking[] }) {
  usePageMeta("pages.account.title", "pages.account.description");
  const session = useSession();
  const ready = useSessionReady();
  const demo = useDemo();
  if (!session && !demo) return <Navigate to="/sign-in?next=/account" replace />;
  const who = session ?? DEMO_GUEST;
  return <AccountView email={who.email} name={who.name} initial={initial} />;
}

function AccountView({ email, name, initial }: { email: string; name: string; initial?: Booking[] }) {
  const { items, loading, late, cancel } = useMyBookings(email, initial);
  const treatments = useCollection<Treatment>("treatments", { pageSize: 100 }).items;
  const team = useCollection<Therapist>("therapists", { pageSize: 50 }).items;
  const settings = useCollection<Settings>("settings", { pageSize: 1 }).items[0];
  const now = businessNow();
<<<<<<< refs/heads/feature/your-account-your-bookings-and-cancelling-ui
=======
  // The server has not said yet who this is: a reload must not send a signed-in customer to sign in.
  if (!session && !demo && !ready) return null;
  if (!session && !demo) return <Navigate to="/sign-in?next=/account" replace />;
  const email = (session?.email ?? DEMO_GUEST).toLowerCase();
  let mine = all.filter((b) => (b.email ?? "").toLowerCase() === email);
  if (mine.length === 0 && demo) mine = all.filter((b) => (b.email ?? "").toLowerCase() === DEMO_GUEST);
>>>>>>> refs/heads/main
  const stamp = (b: Booking) => `${b.date} ${b.start}`;
  const coming = items.filter((b) => isComing(b, now)).sort((a, b) => stamp(a).localeCompare(stamp(b)));
  const past = items.filter((b) => !isComing(b, now)).sort((a, b) => stamp(b).localeCompare(stamp(a)));
  const first = name.split(" ").slice(-1)[0];
  const treatmentOf = (id: string) => treatments.find((t) => t.id === id);
  const nameOf = (id: string) => treatmentOf(id)?.name ?? id;
  const whoOf = (id: string) => shortName(team.find((p) => p.id === id)?.name ?? "");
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
          <p className="flex items-center gap-2 text-ink-soft"><Icon name="mail" size={16} />{email}</p>
          <button type="button" onClick={signOut} data-testid="sign-out" className="inline-flex items-center gap-2 text-ink underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
            <Icon name="logout" size={16} /><T k="pages.account.sign_out" />
          </button>
        </div>
      </header>

      <section className="pt-10" aria-busy={loading}>
        <h2 className="flex items-baseline gap-3 text-[length:var(--size-h2)] leading-[1.04] text-ink">
          <T k="pages.account.coming" /> {!loading && <span className="text-base tabular-nums text-ink-soft">{coming.length}</span>}
        </h2>
        {loading ? (
          <T k="pages.account.loading" as="p" className="mt-6 rounded bg-surface p-5 text-sm text-ink-soft" />
        ) : coming.length === 0 ? (
          <div className="mt-6 flex flex-col gap-6 rounded bg-[var(--tint-1)] p-8 md:flex-row md:items-center md:justify-between" data-testid="account-empty">
            <div>
              <T k="pages.account.empty_title" as="p" className="max-w-[20ch] text-3xl leading-[1.05] tracking-tight text-ink" />
              <T k="pages.account.empty_line" as="p" className="mt-3 max-w-[44ch] text-sm leading-relaxed text-ink-soft" />
            </div>
            <AccentButton to="/book" magnetic className="md:w-72"><Icon name="date" size={16} /><T k="pages.account.book" /></AccentButton>
          </div>
        ) : (
          <ul className="mt-6 flex flex-col gap-3">
            {coming.map((b) => (
              <AccountBookingCard
                key={b.id}
                booking={b}
                name={nameOf(b.treatment)}
                who={whoOf(b.therapist)}
                tint={tintOf(b.treatment, treatmentOf(b.treatment)?.tint)}
                may={settings ? mayCancel(b, settings.cancel_hours, now) : undefined}
                late={late.has(b.id)}
                onCancel={cancel}
              />
            ))}
          </ul>
        )}
      </section>

      <section className="pt-14">
        <T k="pages.account.again" as="h2" className="mb-6 text-[length:var(--size-h2)] leading-[1.04] text-ink" />
        <Grid max={4}>{bookAgain(treatments, items).map((t) => <TreatmentCard key={t.id} treatment={t} />)}</Grid>
      </section>

      {!loading && <AccountPastBookings past={past} nameOf={nameOf} whoOf={whoOf} />}
    </div>
  );
}
