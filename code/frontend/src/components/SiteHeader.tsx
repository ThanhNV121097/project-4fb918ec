import { useState } from "react";
import { Link } from "react-router-dom";
import { T, useContent, useList } from "../editable";
import { useSession } from "../lib/session";
import type { NavItem } from "../lib/spa";
import { digits } from "./ContactDock";
import FitWord from "./FitWord";
import Icon from "./Icon";
import Logo from "./Logo";
import MenuToggle from "./MenuToggle";
import MobileMenu from "./MobileMenu";

/**
 * THE HEADER IS THE NAME. A thin row of small links, the menu's lines below
 * 1024px, the way to book and the account at the far right — and under it THE
 * NAME SET ACROSS THE WHOLE PAGE in one line, with a line of small type tucked
 * under each end of it and a hairline beneath.
 *
 * On the home page that is the first screen. Every other page keeps the thin
 * row and the hairline and leaves the name to the footer, where it is set the
 * same way once more.
 */
export default function SiteHeader({ wordmark = false }: { wordmark?: boolean }) {
  const name = useContent("site.name");
  const links = useList<NavItem>("nav.links");
  const phone = useContent("contact.phone");
  const zalo = useContent("contact.zalo");
  const session = useSession();
  const [menu, setMenu] = useState(false);
  const account = session ? (session.role === "admin" ? "/admin" : "/account") : "/sign-in";
  const accountLabel = useContent(session ? "header.account" : "header.sign_in");
  return (
    <header className="mx-auto max-w-page px-[var(--gutter)] text-ink">
      <div className="flex h-[var(--header-h)] items-center gap-6 text-sm">
        <MenuToggle open={menu} onToggle={() => setMenu((o) => !o)} className="-ml-2 lg:hidden" />
        <nav aria-label="Main" className="hidden items-center gap-7 lg:flex">
          {links.map((l, i) => (
            <Link key={l.href} to={l.href} className="underline-offset-4 hover:underline"><T k={`nav.links.${i}.label`} /></Link>
          ))}
        </nav>
        {!wordmark && (
          <Link to="/" aria-label={name} className="mx-auto lg:mx-0 lg:ml-auto"><Logo /></Link>
        )}
        <div className={`flex items-center gap-1 ${wordmark ? "ml-auto" : ""}`}>
          <Link to="/book" data-testid="header-book" className="hidden items-center gap-2 rounded-[var(--radius-sm)] px-3 py-2 font-medium underline-offset-4 hover:underline sm:inline-flex">
            <Icon name="date" size={16} /><T k="header.book" />
          </Link>
          <Link to={account} aria-label={accountLabel} title={accountLabel} data-testid="header-account"
            className="grid h-10 w-10 place-items-center rounded-full text-ink transition-colors hover:bg-surface">
            <Icon name="account" size={20} />
          </Link>
        </div>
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
        <nav className="flex flex-col gap-3 text-4xl font-medium tracking-tight text-ink" aria-label="Main">
          {links.map((l, i) => (
            <Link key={l.href} to={l.href} onClick={() => setMenu(false)}><T k={`nav.links.${i}.label`} /></Link>
          ))}
          <Link to="/book" onClick={() => setMenu(false)} className="text-accent"><T k="header.book" /></Link>
        </nav>
        <div className="mt-auto flex flex-col gap-3 border-t border-line pt-6 text-base">
          <Link to={account} onClick={() => setMenu(false)} className="inline-flex items-center gap-3">
            <Icon name="account" size={18} />{accountLabel}
          </Link>
          {digits(phone) && <a href={`tel:${digits(phone)}`} className="inline-flex items-center gap-3"><Icon name="phone" size={18} />{phone}</a>}
          {digits(zalo) && <a href={`https://zalo.me/${digits(zalo)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-3"><Icon name="chat" size={18} /><T k="header.zalo" /></a>}
        </div>
      </MobileMenu>
    </header>
  );
}
