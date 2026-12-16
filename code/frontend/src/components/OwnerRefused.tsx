import { Link } from "react-router-dom";
import { T, useContent } from "../editable";
import { usePageMeta } from "../seo";
import { useSession } from "../lib/session";
import { Picture } from "../picture";
import AccentButton from "./AccentButton";
import Icon from "./Icon";

/**
 * What a guest sees at /admin: said plainly, with the two ways on, inside the
 * guest's own header and footer. A bare refusal line was a thin page, and a
 * guest who tapped the account icon by mistake had nowhere to go from it.
 * The owner's side is not drawn here at all; this screen only stands where
 * it would have been.
 */
export default function OwnerRefused() {
  usePageMeta("pages.admin.denied.title");
  const session = useSession();
  const alt = useContent("pages.admin.denied.photo_alt");
  return (
    <section data-testid="owner-refused" className="grid gap-10 py-10 lg:grid-cols-[6fr_5fr] lg:items-center lg:gap-16 lg:py-16">
      <div className="flex min-w-0 flex-col items-start gap-6">
        <T k="pages.admin.denied.title" as="h1" className="max-w-[16ch] text-[length:var(--size-h1)] leading-[1.02] text-ink" />
        <T k="pages.admin.denied.line" as="p" className="max-w-[46ch] text-ink-soft" />
        {session && (
          <p className="flex min-w-0 items-center gap-2 text-sm text-ink-soft">
            <Icon name="account" size={16} />
            <span className="min-w-0 break-words"><T k="pages.admin.denied.signed_in" /> <span className="text-ink">{session.email}</span></span>
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <AccentButton to="/account" className="w-auto"><Icon name="account" size={16} /><T k="pages.admin.denied.account" /></AccentButton>
          <Link to="/admin/sign-in" data-testid="owner-refused-signin" className="inline-flex items-center gap-2 text-sm text-ink underline underline-offset-4">
            <Icon name="login" size={16} /><T k="pages.admin.denied.owner" />
          </Link>
        </div>
      </div>
      <Picture src="/images/about.webp" alt={alt} className="aspect-[4/5] w-full rounded-[var(--radius-sm)] object-cover" />
    </section>
  );
}
