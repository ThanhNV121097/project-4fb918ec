import { Link } from "react-router-dom";
import { useContent } from "../editable";
import OverviewPage from "../components/admin/OverviewPage";
import { Badge } from "../components/admin";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../components/ui/table";
import { useCollection } from "../data";
import { businessNow, formatDate, formatPrice } from "../lib/format";
import { addDays, isUpcoming } from "../lib/booking";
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
  const working = team.filter((p) => !p.status || p.status === "live").length;
  const col = [
    useContent("pages.admin.overview.col_when"), useContent("pages.admin.overview.col_guest"), useContent("pages.admin.overview.col_treatment"),
    useContent("pages.admin.overview.col_who"), useContent("pages.admin.overview.col_status"),
  ];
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
        title: useContent("pages.admin.overview.next"),
        content: (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">{col.map((c) => <TableHead key={c}>{c}</TableHead>)}</TableRow>
            </TableHeader>
            <TableBody>
              {coming.slice(0, 8).map((b) => (
                <TableRow key={b.id}>
                  <TableCell className="tabular-nums">{formatDate(b.date, "medium")}, {clock(b.start)}</TableCell>
                  <TableCell className="whitespace-normal"><Link to="/admin/bookings" className="line-clamp-2 max-w-60 font-medium wrap-anywhere hover:underline">{b.customer}</Link></TableCell>
                  <TableCell className="whitespace-normal text-ink-soft"><span className="line-clamp-2 max-w-60 wrap-anywhere">{treatments.find((t) => t.id === b.treatment)?.name}</span></TableCell>
                  <TableCell className="text-ink-soft">{shortName(team.find((p) => p.id === b.therapist)?.name ?? "")}</TableCell>
                  <TableCell><Badge tone="good">{b.status}</Badge></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ),
      }]}
    />
  );
}
