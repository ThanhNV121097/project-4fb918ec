import { useContent } from "../editable";
import ListPage from "../components/admin/ListPage";
import { Badge } from "../components/admin";
import { nameIn } from "../components/admin/fields";
import type { Column } from "../components/DataTable";
import type { Row } from "../data";
import { formatDate, formatPrice } from "../lib/format";
import { clock } from "../lib/clock";
import { shortName } from "../lib/spa";
import { useAdminNav } from "./admin-nav";

const TONE = { confirmed: "good", completed: "neutral", cancelled: "off", no_show: "danger", pending: "warn" } as const;

/**
 * Every booking, newest day first: a table to search by guest or reference,
 * narrow by status, and open in a dialog to change — a guest who rings to
 * move a time is moved here.
 */
export default function AdminBookings() {
  const nav = useAdminNav();
  const labels = {
    confirmed: useContent("pages.admin.bookings.status_confirmed"),
    completed: useContent("pages.admin.bookings.status_completed"),
    cancelled: useContent("pages.admin.bookings.status_cancelled"),
    no_show: useContent("pages.admin.bookings.status_no_show"),
    pending: useContent("pages.admin.bookings.status_pending"),
  };
  const columns: Column<Row>[] = [
    { key: "date", label: useContent("pages.admin.bookings.col_when"), sortable: true, render: (r) => `${formatDate(String(r.date), "medium")}, ${clock(String(r.start))}` },
    { key: "customer", label: useContent("pages.admin.bookings.col_guest"), sortable: true },
    { key: "treatment", label: useContent("pages.admin.bookings.col_treatment"), render: (r) => nameIn("treatments", r.treatment) },
    { key: "therapist", label: useContent("pages.admin.bookings.col_who"), secondary: true, render: (r) => shortName(nameIn("therapists", r.therapist)) },
    { key: "status", label: useContent("pages.admin.bookings.col_status"), render: (r) => <Badge tone={TONE[String(r.status) as keyof typeof TONE] ?? "neutral"}>{labels[String(r.status) as keyof typeof labels] ?? String(r.status)}</Badge> },
    { key: "price", label: useContent("pages.admin.bookings.col_price"), align: "right", sortable: true, render: (r) => formatPrice(Number(r.price)) },
  ];
  return (
    <ListPage
      collection="bookings"
      title={useContent("pages.admin.bookings.title")}
      nav={nav}
      columns={columns}
      searchPlaceholder={useContent("pages.admin.bookings.search")}
      filters={[{ key: "status", label: useContent("pages.admin.bookings.filter_status"), options: Object.entries(labels) }]}
    />
  );
}
