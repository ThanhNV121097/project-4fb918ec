import { useState } from "react";
import { Link } from "react-router-dom";
import { T, useContent, useList } from "../editable";
import { useCart } from "../lib/cart";
import type { NavItem } from "../lib/shop";
import CartDrawer from "./CartDrawer";
import FitWord from "./FitWord";
import MenuToggle from "./MenuToggle";
import MobileMenu from "./MobileMenu";

/**
 * THE HEADER IS THE NAME. A thin row of small links — the menu's two lines,
 * two or three words, the bag at the far right — and under it THE NAME SET
 * ACROSS THE WHOLE PAGE in one line, with a line of small type tucked under
 * each end of it and a hairline beneath.
 *
 * On the home page that is the first screen. Every other page keeps the thin
 * row and the hairline and leaves the name to the footer, where it is set
 * the same way once more.
 */
export default function SiteHeader({ wordmark = false }: { wordmark?: boolean }) {
  const name = useContent("site.name");
  const links = useList<NavItem>("nav.links");
  const { count } = useCart();
  const [menu, setMenu] = useState(false);
  const [bag, setBag] = useState(false);
  return (
    <header className="mx-auto max-w-page px-[var(--gutter)] text-ink">
      <div className="flex h-[var(--header-h)] items-center gap-8 text-sm">
        <MenuToggle open={menu} onToggle={() => setMenu((o) => !o)} className="-ml-2" />
        <nav aria-label="Main" className="hidden items-center gap-8 lg:flex">
          {links.map((l, i) => (
            <Link key={l.href} to={l.href} className="underline-offset-4 hover:underline"><T k={`nav.links.${i}.label`} /></Link>
          ))}
        </nav>
        {!wordmark && <Link to="/" aria-label={name} className="mx-auto text-xl font-medium tracking-tight lg:mx-0 lg:ml-auto"><T k="site.name" /></Link>}
        <button type="button" onClick={() => setBag(true)} data-testid="open-bag" className={`underline-offset-4 hover:underline ${wordmark ? "ml-auto" : ""}`}>
          <T k="header.bag" />{" "}<span className="tabular-nums">({count})</span>
        </button>
      </div>
      {wordmark && (
        <Link to="/" aria-label={name} className="block">
          <FitWord k="site.name" />
          <span className="mt-3 flex items-end justify-between gap-8 text-xs text-ink-soft">
            <T k="header.left" className="max-w-[20ch]" />
            <T k="header.right" className="max-w-[34ch] text-right" />
          </span>
        </Link>
      )}
      <div className={`border-b border-line ${wordmark ? "mt-4" : ""}`} />

      <MobileMenu open={menu} onClose={() => setMenu(false)}>
        <nav className="flex flex-col gap-4 text-4xl font-medium tracking-tight text-ink" aria-label="Main">
          {links.map((l, i) => (
            <Link key={l.href} to={l.href} onClick={() => setMenu(false)}><T k={`nav.links.${i}.label`} /></Link>
          ))}
          <Link to="/admin" onClick={() => setMenu(false)} className="mt-4 text-base font-normal tracking-normal text-ink-soft"><T k="header.account" /></Link>
        </nav>
      </MobileMenu>

      <CartDrawer open={bag} onClose={() => setBag(false)} checkout="/checkout"
        title={<T k="pages.bag.heading" />} empty={<T k="pages.bag.empty" />}
        pay={<T k="pages.bag.drawer_pay" />} totalLabel={<T k="pages.bag.total" />} />
    </header>
  );
}
