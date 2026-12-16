import { useParams } from "react-router-dom";
import { useContent } from "../editable";
import RecordPage from "../components/admin/RecordPage";
import { useAdminNav } from "./admin-nav";

/** One treatment, open: its fields on the tabs src/data/schema.json gives them. */
export default function AdminTreatment() {
  const { id } = useParams();
  const nav = useAdminNav();
  return <RecordPage collection="treatments" id={id} nav={nav} backTo="/admin/treatments" title={useContent("pages.admin.treatments.title")} />;
}
