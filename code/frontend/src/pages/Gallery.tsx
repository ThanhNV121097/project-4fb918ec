import { Link } from "react-router-dom";
import { T } from "../editable";
import { usePageMeta } from "../seo";
import { useCollection } from "../data";
import { useTableQuery } from "../lib/table";
import { Picture } from "../picture";
import type { GalleryItem } from "../lib/spa";
import Icon from "../components/Icon";
import PageHead from "../components/PageHead";

// Widths, in twelfths, of each row in turn: a wide picture beside a narrow
// one, three even ones, the mirror of the first, then a pair. Every row is
// one height, so the page is a wall of pictures butted together.
const ROWS: readonly (readonly string[])[] = [
  ["md:w-7/12", "md:w-5/12"],
  ["md:w-4/12", "md:w-4/12", "md:w-4/12"],
  ["md:w-5/12", "md:w-7/12"],
  ["md:w-6/12", "md:w-6/12"],
];
const EVEN = ["md:w-full", "md:w-6/12", "md:w-4/12"] as const;

function rowsOf(count: number): number[] {
  const out: number[] = [];
  let left = count;
  for (let i = 0; left > 0; i += 1) {
    const size = ROWS[i % ROWS.length].length;
    out.push(Math.min(size, left));
    left -= size;
  }
  return out;
}

/**
 * THE GALLERY: the pictures large, in rows of one height with different
 * widths, a close-up beside a wide one — the home page's mosaic, all of it.
 * What is shown narrows by what it shows, kept in the address.
 */
export default function Gallery() {
  usePageMeta("pages.gallery.title", "pages.gallery.description");
  const t = useTableQuery({ size: 40 });
  const kind = t.get("kind");
  const { items, total } = useCollection<GalleryItem>("gallery", { where: { kind: kind || undefined }, pageSize: 60 });
  const everything = useCollection<GalleryItem>("gallery", { pageSize: 1 }).total;
  const sizes = rowsOf(items.length);
  let at = 0;
  const pill = (on: boolean) => `rounded-full border px-4 py-2 text-sm transition-colors ${on ? "border-ink bg-ink text-ground" : "border-line bg-surface text-ink hover:border-ink"}`;
  return (
    <div className="pb-8">
      <PageHead k="pages.gallery.heading" aside={<p data-testid="gallery-count"><span className="tabular-nums text-ink">{everything}</span> <T k="pages.gallery.count" /></p>} />
      <div className="flex flex-wrap gap-2 py-6" role="group" aria-label="What the pictures show">
        <button type="button" aria-pressed={!kind} onClick={() => t.set("kind", "")} className={pill(!kind)}><T k="pages.gallery.all" /></button>
        {["treatment", "herbs", "space"].map((k) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => t.set("kind", k)} className={pill(kind === k)}><T k={`pages.gallery.kind_${k}`} /></button>
        ))}
      </div>

      {total === 0 ? (
        <T k="pages.gallery.empty" as="p" className="py-16 text-lg text-ink" />
      ) : (
        <div className="flex flex-col gap-6">
          {sizes.map((n, r) => {
            const widths = n === ROWS[r % ROWS.length].length ? ROWS[r % ROWS.length] : [EVEN[n - 1]];
            const row = items.slice(at, at + n);
            at += n;
            return (
              <div key={r} className={`flex flex-col gap-2 md:flex-row ${n === 3 ? "md:h-[26rem] lg:h-[30rem]" : "md:h-[34rem] lg:h-[40rem]"}`}>
                {row.map((g, i) => (
                  <figure key={g.id} data-record={`gallery:${g.id}`} className={`relative min-w-0 ${widths[Math.min(i, widths.length - 1)]} md:h-full`}>
                    <Picture src={g.image} alt={g.caption ?? ""} width={1400} height={1000} className="aspect-[4/3] w-full object-cover md:aspect-auto md:h-full" />
                    {g.caption && <figcaption className="mt-2 line-clamp-3 text-[0.9375rem] leading-snug text-ink-soft md:absolute md:inset-x-0 md:bottom-0 md:mt-0 md:bg-linear-to-t md:from-[var(--frame-shadow)] md:to-transparent md:p-4 md:pt-12 md:text-[var(--on-photo)]">{g.caption}</figcaption>}
                  </figure>
                ))}
              </div>
            );
          })}
        </div>
      )}

      <p className="mt-12"><Link to="/book" className="inline-flex items-center gap-2 text-sm text-ink underline underline-offset-4"><Icon name="date" size={16} /><T k="pages.gallery.book" /></Link></p>
    </div>
  );
}
