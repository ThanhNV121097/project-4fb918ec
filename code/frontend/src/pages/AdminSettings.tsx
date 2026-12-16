import { useContent } from "../editable";
import SettingsPage from "../components/admin/SettingsPage";
import { fieldsOf } from "../components/admin/fields";
import { saveRecord, useCollection } from "../data";
import { useAdminNav } from "./admin-nav";

/** The booking rules, one record: hours, the gap between guests, how far ahead
 *  and how late a guest may cancel. The booking page reads every one. */
export default function AdminSettings() {
  const nav = useAdminNav();
  const row = useCollection("settings", { pageSize: 1 }).items[0];
  const fields = fieldsOf("settings");
  const pick = (keys: string[]) => fields.filter((f) => keys.includes(f.key));
  const title = useContent("pages.admin.settings.title");
  const hours = useContent("pages.admin.settings.hours");
  const hoursLine = useContent("pages.admin.settings.hours_line");
  const rules = useContent("pages.admin.settings.rules");
  const rulesLine = useContent("pages.admin.settings.rules_line");
  if (!row) return null;
  return (
    <SettingsPage
      title={title}
      nav={nav}
      values={row}
      onSave={(v) => { void saveRecord("settings", { ...row, ...v } as typeof row); }}
      groups={[
        { title: hours, description: hoursLine, fields: pick(["open", "close", "slot_step"]) },
        { title: rules, description: rulesLine, fields: pick(["buffer_minutes", "lead_minutes", "days_ahead", "cancel_hours", "auto_confirm"]) },
      ]}
    />
  );
}
