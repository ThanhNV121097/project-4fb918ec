import { useContent } from "../editable";
import type { NavGroup } from "../components/DashboardLayout";

/**
 * The management area's menu, once, for every page of it. A hook rather than
 * a constant so its words come out of content.json like every other word on
 * the site.
 */
export function useAdminNav(): NavGroup[] {
  return [
    { items: [{ to: "/admin", label: useContent("pages.admin.nav.overview"), roles: ["admin"] }] },
    { heading: useContent("pages.admin.nav.diary"), items: [{ to: "/admin/bookings", label: useContent("pages.admin.nav.bookings"), roles: ["admin"], icon: "bookings" }] },
    {
      heading: useContent("pages.admin.nav.menu"),
      items: [
        { to: "/admin/treatments", label: useContent("pages.admin.nav.treatments"), roles: ["admin"], icon: "tag" },
        { to: "/admin/categories", label: useContent("pages.admin.nav.categories"), roles: ["admin"], icon: "grid" },
        { to: "/admin/therapists", label: useContent("pages.admin.nav.therapists"), roles: ["admin"], icon: "people" },
        { to: "/admin/plans", label: useContent("pages.admin.nav.plans"), roles: ["admin"], icon: "discount" },
      ],
    },
    {
      heading: useContent("pages.admin.nav.site"),
      items: [
        { to: "/admin/reviews", label: useContent("pages.admin.nav.reviews"), roles: ["admin"], icon: "quote" },
        { to: "/admin/gallery", label: useContent("pages.admin.nav.gallery"), roles: ["admin"], icon: "image" },
        { to: "/admin/faqs", label: useContent("pages.admin.nav.faqs"), roles: ["admin"], icon: "info" },
        { to: "/admin/settings", label: useContent("pages.admin.nav.settings"), roles: ["admin"], icon: "settings" },
      ],
    },
  ];
}
