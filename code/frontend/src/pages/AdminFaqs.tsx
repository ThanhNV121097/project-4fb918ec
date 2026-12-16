import { useContent } from "../editable";
import ListPage from "../components/admin/ListPage";
import { useAdminNav } from "./admin-nav";

/** The questions answered on the contact page. */
export default function AdminFaqs() {
  return <ListPage collection="faqs" title={useContent("pages.admin.faqs.title")} nav={useAdminNav()} searchPlaceholder={useContent("pages.admin.faqs.search")} />;
}
