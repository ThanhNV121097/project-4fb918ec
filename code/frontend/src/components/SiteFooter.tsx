import { Link } from "react-router-dom";
import { T, useContent } from "../editable";
import { useCollection } from "../data";
import { Picture } from "../picture";
import type { Category } from "../lib/spa";
import { digits } from "./ContactDock";
import FitWord from "./FitWord";
import Icon from "./Icon";
import PhotoCredits from "./PhotoCredits";
import SocialIcon from "./SocialIcon";

/**
 * THE FOOTER: a photograph the full width of the page on the home page; then
 * one line at the left and three short columns at the right — the kinds of
 * care, where and when we are, and the way round the site; and at the very
 * foot THE NAME ACROSS THE WHOLE PAGE once more. The page ends the way it
 * began.
 */
export default function SiteFooter({ band = false }: { band?: boolean }) {
  const kinds = useCollection<Category>("categories", { pageSize: 12 }).items;
  const image = useContent("footer.image");
  const phone = useContent("contact.phone");
  const zalo = useContent("contact.zalo");
  const email = useContent("contact.email");
  const address = useContent("contact.address");
  const hours = useContent("contact.hours");
  const col = "mb-3 text-xs font-medium text-ink";
  const link = "text-xs text-ink-soft hover:text-ink";
  const line = "flex items-start gap-2.5 text-xs text-ink-soft hover:text-ink";
  const more: [string, string][] = [
    ["/book", "footer.book"], ["/pricing", "footer.pricing"], ["/schedule", "footer.schedule"], ["/about", "footer.about"],
    ["/gallery", "footer.gallery"], ["/contact", "footer.contact"],
  ];
  const rules: [string, string][] = [
    ["/policies/cancellation", "footer.cancellation"], ["/policies/privacy", "footer.privacy"], ["/policies/terms", "footer.terms"],
  ];
  return (
    <footer className="mt-24 text-ink">
      {band && image && <Picture src={image} alt="" width={1800} height={900} className="aspect-[16/9] max-h-[44rem] w-full object-cover" />}
      <div className="mx-auto max-w-page px-[var(--gutter)]">
        <div className="flex flex-col gap-10 py-12 lg:flex-row lg:gap-16">
          <T k="footer.line" as="p" className="max-w-[30ch] text-sm leading-snug lg:w-4/12" />
          <div className="grid flex-1 grid-cols-2 gap-x-10 gap-y-8 border-t border-line pt-6 lg:grid-cols-4">
            <nav aria-label="Treatments">
              <T k="footer.kinds" as="p" className={col} />
              <ul className="flex flex-col gap-1.5">
                {kinds.map((d) => (<li key={d.id}><Link to={`/treatments?category=${d.id}`} className={link}>{d.name}</Link></li>))}
                <li><Link to="/treatments" className={link}><T k="footer.all" /></Link></li>
              </ul>
            </nav>
            <nav aria-label="Visit" className="col-span-2 lg:col-span-1">
              <T k="footer.visit" as="p" className={col} />
              <ul className="flex flex-col gap-2">
                {address && (<li><Link to="/contact" className={line}><Icon name="address" size={14} className="mt-0.5" />{address}</Link></li>)}
                {hours && (<li className={line}><Icon name="hours" size={14} className="mt-0.5" />{hours}</li>)}
                {digits(phone) && (<li><a href={`tel:${digits(phone)}`} className={line}><Icon name="phone" size={14} className="mt-0.5" />{phone}</a></li>)}
                {digits(zalo) && (<li><a href={`https://zalo.me/${digits(zalo)}`} target="_blank" rel="noreferrer" className={line}><SocialIcon network="zalo" size={14} className="mt-0.5" />Zalo {zalo}</a></li>)}
                {email && (<li><a href={`mailto:${email}`} className={line}><Icon name="mail" size={14} className="mt-0.5" />{email}</a></li>)}
              </ul>
            </nav>
            <nav aria-label="Site">
              <T k="footer.site" as="p" className={col} />
              <ul className="flex flex-col gap-1.5">
                {more.map(([to, k]) => (<li key={to}><Link to={to} className={link}><T k={k} /></Link></li>))}
              </ul>
            </nav>
            <nav aria-label="Policies">
              <T k="footer.rules" as="p" className={col} />
              <ul className="flex flex-col gap-1.5">
                {rules.map(([to, k]) => (<li key={to}><Link to={to} className={link}><T k={k} /></Link></li>))}
                <li><Link to="/admin" className={link} data-testid="footer-admin"><T k="footer.admin" /></Link></li>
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
