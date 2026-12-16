import { Link } from "react-router-dom";
import { useContent } from "../editable";
import OverviewPage from "../components/admin/OverviewPage";
import { useCollection } from "../data";
import { businessNow, formatDate, formatPrice } from "../lib/format";
import { addDays, isUpcoming, worksOn } from "../lib/booking";
import { clock } from "../lib/clock";
import { shortName, type Booking, type Therapist, type Treatment } from "../lib/spa";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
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
  const nameOf = (id: string) => treatments.find((t) => t.id === id)?.name ?? id;
  const booked = bookings.filter((b) => b.status !== "cancelled");
  const most = treatments
    .map((t) => ({ id: t.id, name: t.name, count: booked.filter((b) => b.treatment === t.id).length }))
    .filter((m) => m.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
  const top = Math.max(1, ...most.map((m) => m.count));
  const heads = [useContent("pages.admin.overview.col_when"), useContent("pages.admin.overview.col_guest"), useContent("pages.admin.overview.col_treatment"), useContent("pages.admin.overview.col_with")];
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
          <ul className="flex flex-wrap gap-2 text-sm">
            {onToday.map((p) => (
              <li key={p.id} className="flex items-baseline gap-3 rounded-md border border-line px-3 py-2">
                <span className="min-w-0 break-words font-medium">{shortName(p.name)}</span>
                <span className="tabular-nums text-ink-soft">{clock(p.shift_start ?? "09:00")}–{clock(p.shift_end ?? "21:00")}</span>
              </li>
            ))}
          </ul>
        ),
      }, {
        title: useContent("pages.admin.overview.next"),
        content: (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {heads.map((h) => <TableHead key={h}>{h}</TableHead>)}
              </TableRow>
            </TableHeader>
            <TableBody>
              {coming.slice(0, 6).map((b) => (
                <TableRow key={b.id}>
                  <TableCell className="whitespace-nowrap tabular-nums">{formatDate(b.date, "medium")}, {clock(b.start)}</TableCell>
                  <TableCell className="whitespace-normal break-words"><Link to="/admin/bookings" className="font-medium hover:underline">{b.customer}</Link></TableCell>
                  <TableCell className="whitespace-normal break-words">{nameOf(b.treatment)}</TableCell>
                  <TableCell className="whitespace-normal break-words text-ink-soft">{shortName(team.find((p) => p.id === b.therapist)?.name ?? "")}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ),
      }, {
        title: useContent("pages.admin.overview.most"),
        content: (
          <ol className="flex flex-col gap-3 text-sm">
            {most.map((m) => (
              <li key={m.id} className="grid grid-cols-[minmax(0,14rem)_1fr_auto] items-center gap-4">
                <Link to={`/admin/treatments/${m.id}`} className="break-words font-medium hover:underline">{m.name}</Link>
                <span className="h-2 rounded-full bg-line"><span className="block h-2 rounded-full bg-ink" style={{ width: `${Math.round((m.count / top) * 100)}%` }} /></span>
                <span className="text-right tabular-nums text-ink-soft">{m.count}</span>
              </li>
            ))}
          </ol>
        ),
      }]}
    />
  );
}
