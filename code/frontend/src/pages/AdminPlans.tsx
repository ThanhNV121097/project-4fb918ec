import { useContent } from "../editable";
import ListPage from "../components/admin/ListPage";
import { useAdminNav } from "./admin-nav";

/** The plans the pricing page compares. */
export default function AdminPlans() {
  return <ListPage collection="plans" title={useContent("pages.admin.plans.title")} nav={useAdminNav()} search={false} />;
}
