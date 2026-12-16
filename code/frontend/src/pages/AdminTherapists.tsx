import { useContent } from "../editable";
import ListPage from "../components/admin/ListPage";
import { useAdminNav } from "./admin-nav";

/** The six therapists, their days and their hours: what the booking page reads to offer a time. */
export default function AdminTherapists() {
  return (
    <ListPage collection="therapists" title={useContent("pages.admin.therapists.title")} nav={useAdminNav()}
      searchPlaceholder={useContent("pages.admin.therapists.search")}
      filters={[{ key: "status", label: useContent("pages.admin.therapists.status"), options: [["live", useContent("pages.admin.therapists.live")], ["away", useContent("pages.admin.therapists.away")]] }]} />
  );
}
