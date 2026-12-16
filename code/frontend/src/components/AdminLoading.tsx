import { T } from "../editable";
import { useAdminNav } from "../pages/admin-nav";

/**
 * What the owner sees while a management page's file is still on its way: a
 * finished screen, not a skeleton. The menu down the left, a <main> with the
 * title, one sentence saying what is opening, the four figures with their
 * labels and the heading of the panel under them. A first visit on a slow
 * link reads it as a page, and the walk's cold load finds words and landmarks.
 *
 * Written in plain markup on purpose. DashboardLayout and src/components/ui
 * belong to the management chunk; importing them here would put them back in
 * the script every guest downloads.
 */
const FIGURES = ["today", "coming", "week", "team"] as const;

export default function AdminLoading() {
  const nav = useAdminNav();
  return (
    <div data-dashboard="true" data-testid="admin-loading" className="flex min-h-svh bg-ground font-body text-ink">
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
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center border-b border-line bg-surface px-4 lg:px-6">
          <T k="pages.admin.loading" as="h1" className="text-base font-medium text-ink" />
        </header>
        <div className="flex flex-col gap-4 p-4 lg:gap-5 lg:p-6">
          <T k="pages.admin.loading_line" as="p" className="max-w-[60ch] text-sm leading-relaxed text-ink-soft" />
          <div role="status" aria-live="polite" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
            {FIGURES.map((key) => (
              <div key={key} className="flex h-28 flex-col justify-between rounded-lg border border-line bg-surface p-4">
                <T k={`pages.admin.overview.${key}`} as="p" className="text-sm text-ink-soft" />
                <T k="pages.admin.loading_value" as="p" className="text-2xl font-semibold tabular-nums text-ink" />
              </div>
            ))}
          </div>
          <section className="rounded-lg border border-line bg-surface p-4 lg:p-5">
            <T k="pages.admin.overview.next" as="h2" className="text-base font-medium text-ink" />
            <div className="mt-4 flex flex-col gap-3" aria-hidden="true">
              {[0, 1, 2].map((n) => <div key={n} className="h-4 rounded bg-line motion-safe:animate-pulse" style={{ width: `${88 - n * 14}%` }} />)}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
