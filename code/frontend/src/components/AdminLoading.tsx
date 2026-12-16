import { T } from "../editable";
import { useAdminNav } from "../pages/admin-nav";

/**
 * What the owner sees while a management page's file is still on its way: the
 * dashboard's own shell (the menu down the left, the title bar, the four
 * figures as empty tiles), so the first paint of /admin is never a blank page.
 *
 * Written in plain markup on purpose. DashboardLayout and src/components/ui
 * belong to the management chunk; importing them here would put them back in
 * the script every guest downloads.
 */
export default function AdminLoading() {
  const nav = useAdminNav();
  return (
    <div data-dashboard="true" data-testid="admin-loading" role="status" aria-live="polite" className="flex min-h-svh bg-ground font-body text-ink">
      <aside className="hidden w-64 shrink-0 flex-col gap-6 border-r border-line bg-surface p-3 lg:flex">
        <p className="flex h-8 items-center px-2 text-sm font-semibold"><T k="site.name" /></p>
        <nav aria-label="Sections" className="flex flex-col gap-4">
          {nav.map((g, i) => (
            <div key={g.heading ?? `group-${i}`} className="flex flex-col gap-1">
              {g.heading && <p className="px-2 text-xs text-ink-soft">{g.heading}</p>}
              {g.items.map((item) => (
                <p key={item.to} className="rounded-md px-2 py-1.5 text-sm text-ink-soft">{item.label}</p>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center border-b border-line bg-surface px-4 lg:px-6">
          <T k="pages.admin.loading" as="h1" className="text-base font-medium text-ink" />
        </header>
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4 lg:p-6" aria-hidden="true">
          {[0, 1, 2, 3].map((n) => <div key={n} className="h-28 rounded-lg border border-line bg-surface motion-safe:animate-pulse" />)}
        </div>
        <div className="mx-4 h-64 rounded-lg border border-line bg-surface motion-safe:animate-pulse lg:mx-6" aria-hidden="true" />
      </div>
    </div>
  );
}
