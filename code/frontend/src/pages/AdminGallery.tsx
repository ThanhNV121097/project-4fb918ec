import { useContent } from "../editable";
import ListPage from "../components/admin/ListPage";
import { useAdminNav } from "./admin-nav";

/** The pictures on the gallery page. */
export default function AdminGallery() {
  return <ListPage collection="gallery" title={useContent("pages.admin.gallery.title")} nav={useAdminNav()} search={false} />;
}
