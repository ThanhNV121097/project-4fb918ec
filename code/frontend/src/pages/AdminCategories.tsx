import { useContent } from "../editable";
import ListPage from "../components/admin/ListPage";
import { useAdminNav } from "./admin-nav";

/** The kinds of care the menu is sorted into: a short list, edited in a dialog. */
export default function AdminCategories() {
  return <ListPage collection="categories" title={useContent("pages.admin.categories.title")} nav={useAdminNav()} search={false} />;
}
