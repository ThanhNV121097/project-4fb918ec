import { useContent } from "../editable";
import ListPage from "../components/admin/ListPage";
import { useCollection } from "../data";
import type { Category } from "../lib/spa";
import { useAdminNav } from "./admin-nav";

/** Every treatment, as a list to search, filter, add to and edit. Its columns
 *  and its form come from src/data/schema.json. */
export default function AdminTreatments() {
  const nav = useAdminNav();
  const kinds = useCollection<Category>("categories", { pageSize: 12 }).items;
  return (
    <ListPage
      collection="treatments"
      title={useContent("pages.admin.treatments.title")}
      nav={nav}
      rowHref={(r) => `/admin/treatments/${r.id}`}
      searchPlaceholder={useContent("pages.admin.treatments.search")}
      filters={[
        { key: "status", label: useContent("pages.admin.treatments.status"), options: [["live", useContent("pages.admin.treatments.live")], ["draft", useContent("pages.admin.treatments.draft")]] },
        { key: "category", label: useContent("pages.admin.treatments.kind"), options: kinds.map((k) => [k.id, k.name] as const) },
      ]}
    />
  );
}
