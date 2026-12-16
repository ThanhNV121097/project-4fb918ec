import { Link } from "react-router-dom";
import { T, useContent } from "../editable";
import { usePageMeta } from "../seo";
import { useCollection } from "../data";
import { formatPrice } from "../lib/format";
import { lengthsOf, type Category, type Plan, type Treatment } from "../lib/spa";
import AccentButton from "../components/AccentButton";
import Icon from "../components/Icon";
import PageHead from "../components/PageHead";
import { tintOf } from "../components/TreatmentCard";

/** What one visit costs inside a set, and what the set saves against paying visit by visit. */
function perVisit(plan: Plan): number {
  return Math.round(plan.price / Math.max(1, plan.visits));
}
function saved(plan: Plan, single: Plan | undefined): number {
  if (!single || plan.visits < 2) return 0;
  return Math.max(0, Math.round((1 - perVisit(plan) / single.price) * 100));
}

/**
 * PLANS TO COMPARE: the single visit and the two sets side by side, each on
 * its own tint, the figures a guest weighs lined up in columns — and under
 * them every treatment by length and price, which is the other comparison a
 * guest makes. Sets are bought at the spa; each visit is still booked online.
 */
export default function Pricing() {
  usePageMeta("pages.pricing.title", "pages.pricing.description");
  const plans = useCollection<Plan>("plans", { pageSize: 6 }).items;
  const treatments = useCollection<Treatment>("treatments", { where: { status: "live" }, pageSize: 100 }).items;
  const kinds = useCollection<Category>("categories", { pageSize: 12 }).items;
  const single = plans.find((p) => p.visits === 1);
  const minWord = useContent("pages.pricing.min");
  const days = useContent("pages.pricing.days");
  const sameVisit = useContent("pages.pricing.same_visit");
  const plansLabel = useContent("pages.pricing.heading");
  const menuLabel = useContent("pages.pricing.menu_title");
  const bookLabel = useContent("pages.pricing.col_book");
  const most = "mb-3 block h-3 text-[11px] font-medium uppercase leading-3 tracking-[0.14em] text-ink before:mr-2 before:inline-block before:h-1.5 before:w-1.5 before:rounded-full before:bg-accent before:align-middle";
  const th = "py-3 pr-6 text-left text-xs font-normal uppercase tracking-wider text-ink-soft";
  const rows: { label: string; cell: (p: Plan) => React.ReactNode }[] = [
    { label: useContent("pages.pricing.row_visits"), cell: (p) => <span className="tabular-nums">{p.visits}</span> },
    { label: useContent("pages.pricing.row_minutes"), cell: (p) => <span className="tabular-nums">{p.minutes} {minWord}</span> },
    { label: useContent("pages.pricing.row_valid"), cell: (p) => (p.valid_days ? <span className="tabular-nums">{p.valid_days} {days}</span> : sameVisit) },
    { label: useContent("pages.pricing.row_each"), cell: (p) => <span className="tabular-nums">{formatPrice(perVisit(p))}</span> },
    { label: useContent("pages.pricing.row_save"), cell: (p) => (saved(p, single) > 0 ? <span className="tabular-nums">{saved(p, single)}%</span> : "–") },
    { label: useContent("pages.pricing.row_includes"), cell: (p) => <ul className="flex flex-col gap-1.5">{(p.perks ?? []).map((x) => <li key={x} className="flex items-start gap-2"><Icon name="check" size={14} className="mt-1" /><span>{x}</span></li>)}</ul> },
    { label: useContent("pages.pricing.row_best"), cell: (p) => p.best_for },
  ];
  return (
    <div className="pb-8">
      <PageHead k="pages.pricing.heading" aside={<T k="pages.pricing.aside" />} />

      {/* From 768px: a real table, one column a plan. */}
      <div className="mt-10 hidden md:block">
        <table data-testid="plans-table" aria-label={plansLabel} className="w-full table-fixed border-separate border-spacing-x-3 text-sm">
          <colgroup><col className="w-[14%]" />{plans.map((p) => <col key={p.id} />)}</colgroup>
          <thead>
            <tr>
              <td />
              {plans.map((p) => (
                <th key={p.id} scope="col" data-record={`plans:${p.id}`} className={`rounded p-5 text-left align-top font-normal ${p.featured ? "bg-[var(--accent-soft)]" : tintOf(p.id)}`}>
                  <span className={p.featured ? most : most.replace(/before:\S+/g, "").trim()}>{p.featured && <T k="pages.pricing.most" />}</span>
                  <span className="block text-2xl leading-tight tracking-tight text-ink">{p.name}</span>
                  <span className="mt-1 block min-h-[2.5rem] text-xs leading-snug text-ink-soft">{p.tagline}</span>
                  <span className="mt-5 block text-4xl font-medium leading-none tabular-nums tracking-tight text-ink">{formatPrice(p.price)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="align-top">
                <th scope="row" className={`${th} border-t border-line`}>{r.label}</th>
                {plans.map((p) => <td key={p.id} className="border-t border-line px-5 py-4 text-ink">{r.cell(p)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Below 768px: each plan on its own, the same rows. */}
      <div className="mt-8 flex flex-col gap-4 md:hidden">
        {plans.map((p) => (
          <article key={p.id} data-record={`plans:${p.id}`} className={`rounded p-5 ${p.featured ? "bg-[var(--accent-soft)]" : tintOf(p.id)}`}>
            {p.featured && <T k="pages.pricing.most" as="span" className={most} />}
            <h2 className="text-2xl leading-tight tracking-tight text-ink">{p.name}</h2>
            <p className="mt-1 text-xs text-ink-soft">{p.tagline}</p>
            <p className="mt-4 text-4xl font-medium leading-none tabular-nums tracking-tight text-ink">{formatPrice(p.price)}</p>
            <dl className="mt-5 text-sm">
              {rows.map((r) => (
                <div key={r.label} className="border-t border-line py-3">
                  <dt className="text-xs uppercase tracking-wider text-ink-soft">{r.label}</dt>
                  <dd className="mt-1 text-ink">{r.cell(p)}</dd>
                </div>
              ))}
            </dl>
          </article>
        ))}
      </div>

      <T k="pages.pricing.note" as="p" className="mt-6 max-w-[64ch] text-xs leading-relaxed text-ink-soft" />
      <div className="mt-8 max-w-sm"><AccentButton to="/book" magnetic testid="pricing-book"><Icon name="date" size={16} /><T k="pages.pricing.book" /></AccentButton></div>

      <section className="mt-20 lg:mt-28">
        <div className="flex items-end justify-between gap-8 border-b border-line pb-4">
          <T k="pages.pricing.menu_title" as="h2" className="text-[length:var(--size-h2)] leading-[1.04] text-ink" />
          <T k="pages.pricing.menu_aside" as="p" className="hidden max-w-[30ch] text-right text-xs leading-snug text-ink-soft md:block" />
        </div>
        <table data-testid="menu-table" aria-label={menuLabel} className="mt-2 w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wider text-ink-soft">
              <th scope="col" className="py-3 pr-4 font-normal"><T k="pages.pricing.col_treatment" /></th>
              <th scope="col" className="hidden py-3 pr-4 font-normal md:table-cell"><T k="pages.pricing.col_kind" /></th>
              <th scope="col" className="py-3 pr-4 text-right font-normal"><span className="tabular-nums">60</span> {minWord}</th>
              <th scope="col" className="py-3 pr-4 text-right font-normal"><span className="tabular-nums">90</span> {minWord}</th>
              <th scope="col" aria-label={bookLabel} className="py-3 text-right font-normal" />
            </tr>
          </thead>
          <tbody>
            {treatments.map((t) => {
              const at = (m: number) => lengthsOf(t).find((l) => l.minutes === m);
              return (
                <tr key={t.id} data-record={`treatments:${t.id}`} className="border-t border-line align-baseline">
                  <th scope="row" className="py-3.5 pr-4 text-left font-normal text-ink"><Link to={`/treatments/${t.id}`} className="break-words underline-offset-4 hover:underline">{t.name}</Link></th>
                  <td className="hidden py-3.5 pr-4 text-ink-soft md:table-cell">{kinds.find((k) => k.id === t.category)?.name}</td>
                  <td className="py-3.5 pr-4 text-right tabular-nums text-ink">{at(60) ? formatPrice(at(60)?.price) : "–"}</td>
                  <td className="py-3.5 pr-4 text-right tabular-nums text-ink">{at(90) ? formatPrice(at(90)?.price) : "–"}</td>
                  <td className="py-3.5 text-right"><Link to={`/book?treatment=${t.id}`} className="inline-flex items-center gap-1 text-xs font-medium text-ink underline underline-offset-4 hover:text-accent"><T k="pages.pricing.col_book" /><span className="sr-only"> {t.name}</span><Icon name="next" size={14} /></Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
