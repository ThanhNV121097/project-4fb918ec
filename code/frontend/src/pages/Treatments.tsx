import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { T } from "../editable";
import { usePageMeta } from "../seo";
import { useCollection } from "../data";
import { useTableQuery } from "../lib/table";
import { lengthsOf, type Category, type Treatment } from "../lib/spa";
import Grid from "../components/Grid";
import Icon from "../components/Icon";
import PageHead from "../components/PageHead";
import Select from "../components/Select";
import TreatmentCard from "../components/TreatmentCard";
import { useContent } from "../editable";

const PAGE = 12;

/**
 * THE MENU: every treatment on its pastel tile, four across. What narrows it
 * is what a guest narrows by — the kind of care, and whether it is an hour or
 * ninety minutes — and it lives in the address, so "hair wash in 90 minutes"
 * is a link somebody can send and the list is where they left it when they
 * come back from a treatment.
 */
export default function Treatments() {
  usePageMeta("pages.treatments.title", "pages.treatments.description");
  const t = useTableQuery({ size: PAGE });
  const kinds = useCollection<Category>("categories", { pageSize: 12 }).items;
  const chosen = t.get("category");
  const length = t.get("length");
  const sort = t.get("order");
  const all = useCollection<Treatment>("treatments", {
    where: { status: "live", category: chosen || undefined }, q: t.q, search: ["name", "summary", "description"],
    sort: sort || undefined, pageSize: 200,
  }).items;
  const everything = useCollection<Treatment>("treatments", { where: { status: "live" }, pageSize: 1 }).total;
  const shown = useMemo(
    () => (length ? all.filter((x) => lengthsOf(x).some((l) => String(l.minutes) === length)) : all),
    [all, length],
  );
  const [more, setMore] = useState(1);
  const page = shown.slice(0, PAGE * more);
  const kind = kinds.find((k) => k.id === chosen);
  const sorts = [
    { value: "", label: useContent("pages.treatments.sort_popular") },
    { value: "price", label: useContent("pages.treatments.sort_low") },
    { value: "-price", label: useContent("pages.treatments.sort_high") },
  ];
  const pill = (on: boolean) =>
    `rounded-full border px-4 py-2 text-sm transition-colors ${on ? "border-ink bg-ink text-ground" : "border-line bg-surface text-ink hover:border-ink"}`;
  return (
    <div className="pb-8">
      <PageHead k="pages.treatments.heading"
        aside={<p data-testid="treatments-count"><span className="tabular-nums text-ink">{everything}</span> <T k={everything === 1 ? "pages.treatments.count_one" : "pages.treatments.count"} /></p>} />

      <div className="flex flex-col gap-5 py-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Kind of care">
          <button type="button" aria-pressed={!chosen} onClick={() => t.set("category", "")} className={pill(!chosen)} data-testid="kind-all"><T k="pages.treatments.all" /></button>
          {kinds.map((k) => (
            <button key={k.id} type="button" aria-pressed={chosen === k.id} onClick={() => t.set("category", k.id)} className={pill(chosen === k.id)} data-testid={`kind-${k.id}`}>{k.name}</button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex gap-2" role="group" aria-label="Length">
            {["60", "90"].map((m) => (
              <button key={m} type="button" aria-pressed={length === m} onClick={() => t.set("length", length === m ? "" : m)} className={pill(length === m)}>
                <span className="tabular-nums">{m}</span> <T k="pages.treatments.min" />
              </button>
            ))}
          </div>
          <Select value={sort} onChange={(v) => t.set("order", v)} options={sorts} aria-label="Sort" className="w-52" />
        </div>
      </div>

      {kind?.blurb && <p className="mb-6 max-w-[56ch] text-sm leading-relaxed text-ink-soft">{kind.blurb}</p>}

      {shown.length === 0 ? (
        <div className="rounded bg-surface px-6 py-16">
          <T k="pages.treatments.empty" as="p" className="max-w-[40ch] text-lg text-ink" />
          <button type="button" onClick={t.clear} data-testid="treatments-clear"
            className="mt-6 inline-flex items-center gap-2 rounded-[var(--radius-sm)] border border-ink px-5 py-3 text-xs font-medium uppercase tracking-[0.14em] text-ink hover:bg-ink hover:text-ground">
            <Icon name="refresh" size={14} /><T k="pages.treatments.clear" />
          </button>
        </div>
      ) : (
        <Grid max={4}>{page.map((p) => <TreatmentCard key={p.id} treatment={p} kind={kinds.find((k) => k.id === p.category)?.name} />)}</Grid>
      )}

      {page.length < shown.length && (
        <div className="mt-10 flex justify-center">
          <button type="button" onClick={() => setMore((n) => n + 1)} className="rounded-full border border-line bg-surface px-6 py-3 text-sm hover:border-ink"><T k="pages.treatments.more" /></button>
        </div>
      )}

      <section className="mx-[calc(var(--gutter)*-1)] mt-20 bg-[var(--accent-soft)] px-[var(--gutter)] py-14 lg:mt-28">
        <div className="mx-auto flex max-w-page flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <T k="pages.treatments.band_title" as="h2" className="max-w-[16ch] text-[length:var(--size-h2)] leading-[1.04] text-ink" />
            <T k="pages.treatments.band_line" as="p" className="mt-4 max-w-[46ch] text-sm leading-relaxed text-ink-soft" />
          </div>
          <Link to="/contact" className="inline-flex items-center gap-2 self-start rounded-[var(--radius-sm)] border border-ink px-6 py-3.5 text-xs font-medium uppercase tracking-[0.14em] text-ink hover:bg-ink hover:text-ground lg:self-auto">
            <Icon name="chat" size={16} /><T k="pages.treatments.band_cta" />
          </Link>
        </div>
      </section>
    </div>
  );
}
