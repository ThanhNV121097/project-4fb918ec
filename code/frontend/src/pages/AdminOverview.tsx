import { Link } from "react-router-dom";
import { useContent } from "../editable";
import OverviewPage from "../components/admin/OverviewPage";
import { useCollection } from "../data";
import { businessNow, formatDate, formatPrice } from "../lib/format";
import { addDays, isUpcoming, worksOn } from "../lib/booking";
import { clock } from "../lib/clock";
import { shortName, type Booking, type Therapist, type Treatment } from "../lib/spa";
import { useAdminNav } from "./admin-nav";

/**
 * The first screen of the owner's side: what is booked today, what is still
 * to come and what it comes to, who is working — and under them the next
 * bookings, the question the person signing in at nine is asking.
 */
export default function AdminOverview() {
  const nav = useAdminNav();
  const bookings = useCollection<Booking>("bookings", { pageSize: 1000 }).items;
  const team = useCollection<Therapist>("therapists", { pageSize: 50 }).items;
  const treatments = useCollection<Treatment>("treatments", { pageSize: 100 }).items;
  const now = businessNow();
  const coming = bookings.filter((b) => isUpcoming(b, now)).sort((a, b) => `${a.date} ${a.start}`.localeCompare(`${b.date} ${b.start}`));
  const today = coming.filter((b) => b.date === now.day).length;
  const week = coming.filter((b) => b.date <= addDays(now.day, 6)).reduce((sum, b) => sum + (b.price ?? 0), 0);
  const live = team.filter((p) => !p.status || p.status === "live");
  const working = live.length;
  const onToday = live.filter((p) => worksOn(p, now.day));
  return (
    <OverviewPage
      title={useContent("pages.admin.overview.title")}
      nav={nav}
      stats={[
        { label: useContent("pages.admin.overview.today"), value: today, icon: "date", to: "/admin/bookings", note: formatDate(now.day, "long") },
        { label: useContent("pages.admin.overview.coming"), value: coming.length, icon: "bookings", to: "/admin/bookings" },
        { label: useContent("pages.admin.overview.week"), value: formatPrice(week), icon: "cash", note: useContent("pages.admin.overview.week_note") },
        { label: useContent("pages.admin.overview.team"), value: working, icon: "people", to: "/admin/therapists" },
      ]}
      panels={[{
        title: useContent("pages.admin.overview.on_shift"),
        content: (
          <ul className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {onToday.map((p) => (
              <li key={p.id} className="flex items-baseline justify-between gap-4 border-b border-line pb-2">
                <span className="min-w-0 break-words font-medium">{shortName(p.name)}</span>
                <span className="tabular-nums text-ink-soft">{clock(p.shift_start ?? "09:00")}–{clock(p.shift_end ?? "21:00")}</span>
              </li>
            ))}
          </ul>
        ),
      }, {
        title: useContent("pages.admin.overview.next"),
        content: (
          <div className="flex flex-col gap-2 text-sm">
            {coming.slice(0, 3).map((b) => (
              <p key={b.id} className="break-words">
                <span className="tabular-nums text-ink-soft">{formatDate(b.date, "medium")}, {clock(b.start)}</span>{" — "}
                <Link to="/admin/bookings" className="font-medium hover:underline">{b.customer}</Link>, {treatments.find((t) => t.id === b.treatment)?.name} <span className="text-ink-soft">({shortName(team.find((p) => p.id === b.therapist)?.name ?? "")})</span>
              </p>
            ))}
          </div>
        ),
      }]}
    />
  );
}
