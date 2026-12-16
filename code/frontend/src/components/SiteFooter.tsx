import { Link } from "react-router-dom";
import { T, useContent } from "../editable";
import { useCollection } from "../data";
import { Picture } from "../picture";
import type { Department } from "../lib/shop";
import FitWord from "./FitWord";
import PhotoCredits from "./PhotoCredits";

/**
 * THE FOOTER: a photograph the full width of the page when there is one;
 * then one line at the left and three short columns at the right; and at the
 * very foot THE NAME ACROSS THE WHOLE PAGE once more, with a small line
 * beside its first letter. The page ends the way it began.
 */
export default function SiteFooter() {
  const departments = useCollection<Department>("categories", { pageSize: 24 }).items;
  const image = useContent("footer.image");
  const col = "mb-3 text-xs font-medium text-ink";
  const link = "text-xs text-ink-soft hover:text-ink";
  return (
    <footer className="mt-24 text-ink">
      {image && <Picture src={image} alt="" width={1800} height={900} className="aspect-[16/9] max-h-[44rem] w-full object-cover" />}
      <div className="mx-auto max-w-page px-[var(--gutter)]">
        <div className="flex flex-col gap-10 py-12 lg:flex-row lg:gap-16">
          <T k="footer.line" as="p" className="max-w-[30ch] text-sm leading-snug lg:w-5/12" />
          <div className="flex flex-1 flex-wrap gap-x-16 gap-y-8 border-t border-line pt-6">
            {departments.length > 0 && (
              <nav aria-label="Shop">
                <T k="footer.departments" as="p" className={col} />
                <ul className="flex flex-col gap-1.5">
                  {departments.map((d) => (<li key={d.id}><Link to={`/shop?category=${d.id}`} className={link}>{d.name}</Link></li>))}
                </ul>
              </nav>
            )}
            <nav aria-label="Help">
              <T k="footer.help" as="p" className={col} />
              <ul className="flex flex-col gap-1.5">
                <li><Link to="/contact" className={link}><T k="footer.contact" /></Link></li>
                <li><Link to="/bag" className={link}><T k="footer.bag" /></Link></li>
                <li><Link to="/admin" className={link}><T k="footer.admin" /></Link></li>
              </ul>
            </nav>
          </div>
        </div>
        <PhotoCredits className="pb-6 text-xs text-ink-soft" />
        <FitWord k="site.name" className="pb-4" />
      </div>
    </footer>
  );
}
