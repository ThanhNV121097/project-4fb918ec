import { useContent } from "../editable";
import ListPage from "../components/admin/ListPage";
import { useAdminNav } from "./admin-nav";

/** What guests said, shown on the treatment pages and on the About page. */
export default function AdminReviews() {
  return <ListPage collection="reviews" title={useContent("pages.admin.reviews.title")} nav={useAdminNav()} searchPlaceholder={useContent("pages.admin.reviews.search")} />;
}
