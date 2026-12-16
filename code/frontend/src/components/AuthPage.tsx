import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { T, useContent } from "../editable";
import { usePageMeta } from "../seo";
import { signIn, signOut, useSession } from "../lib/session";
import { MAX_LENGTH, focusFirstInvalid } from "../lib/forms";
import { Picture } from "../picture";
import AccentButton from "./AccentButton";
import Icon from "./Icon";

/** Where signing in lands: the page the guest was on, if it is one of ours and
 *  not the management area; else their account. */
export function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/admin") ? next : "/account";
}

const input = "w-full appearance-none rounded-[var(--radius-sm)] border border-field bg-surface px-4 py-3 text-ink";

/**
 * SIGN IN and CREATE AN ACCOUNT, one layout: a photograph the page is hung
 * on, with the thin frame over it saying what an account is for, and at the
 * right the form — the two or three fields, the one warm button, and the way
 * to the other form. Customers only; the owner's door is /admin/sign-in.
 */
export default function AuthPage({ mode }: { mode: "in" | "up" }) {
  const key = mode === "in" ? "signin" : "register";
  usePageMeta(`pages.${key}.title`, `pages.${key}.description`);
  const session = useSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const image = useContent("pages.signin.image");
  const [error, setError] = useState("");
  const other = `${mode === "in" ? "/register" : "/sign-in"}${params.get("next") ? `?next=${encodeURIComponent(params.get("next") ?? "")}` : ""}`;

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const email = String(data.get("email") ?? "").trim();
    if (!email || !form.checkValidity()) {
      setError("invalid");
      focusFirstInvalid(form);
      return;
    }
    signIn(email, String(data.get("name") ?? "") || undefined, "customer");
    navigate(next);
  }

  return (
    <div className="grid lg:grid-cols-2">
      <div className="relative -mx-[var(--gutter)] flex min-h-[26rem] items-center justify-center overflow-hidden bg-[var(--photo-deep)] text-[var(--on-photo)] lg:mx-0 lg:-ml-[var(--gutter)] lg:min-h-[44rem]">
        {image && <Picture src={image} alt="" loading="eager" width={1100} height={1300} className="absolute inset-0 h-full w-full object-cover" />}
        <div className="relative flex h-[22rem] w-[78%] max-w-[22rem] flex-col justify-between border border-[var(--frame)] bg-[image:var(--frame-wash)] p-5 backdrop-blur-[2px] [text-shadow:0_0_2px_var(--frame-shadow),0_0_8px_var(--frame-shadow),0_0_22px_var(--frame-shadow)]">
          <T k="pages.signin.frame_title" className="max-w-[9ch] text-3xl leading-[1.02] tracking-tight" />
          <span className="flex items-end justify-between gap-4 border-t border-[var(--frame)] pt-3 text-xs">
            <span><T k="pages.signin.frame_left" className="block font-normal" /></span>
            <span className="text-right"><T k="pages.signin.frame_right" className="block font-normal" /></span>
          </span>
        </div>
      </div>

      <div className="flex flex-col justify-center gap-8 py-12 lg:py-16 lg:pl-16">
        <div>
          <T k={`pages.${key}.heading`} as="h1" className="text-[length:var(--size-h1)] leading-[1.02] text-ink" />
          <T k={`pages.${key}.lead`} as="p" className="mt-4 max-w-[44ch] text-sm leading-relaxed text-ink-soft" />
        </div>

        {session ? (
          <div className="flex max-w-[26rem] flex-col gap-4 rounded bg-surface p-5 text-sm" data-testid="already-in">
            <p className="text-ink"><T k="pages.signin.already" /> <span className="font-medium">{session.email}</span></p>
            <p className="flex flex-wrap gap-x-6 gap-y-2">
              <Link to={next} className="inline-flex items-center gap-2 underline underline-offset-4"><Icon name="next" size={16} /><T k="pages.signin.continue" /></Link>
              <button type="button" onClick={signOut} className="inline-flex items-center gap-2 underline underline-offset-4"><Icon name="logout" size={16} /><T k="pages.signin.out" /></button>
            </p>
          </div>
        ) : (
          <form onSubmit={submit} noValidate={false} className="flex max-w-[26rem] flex-col gap-4">
            {mode === "up" && (
              <label className="flex flex-col gap-2 text-sm"><T k="pages.signin.name" className="text-ink-soft" />
                <input id="reg-name" name="name" autoComplete="name" required maxLength={MAX_LENGTH.name} className={input} /></label>
            )}
            <label className="flex flex-col gap-2 text-sm"><T k="pages.signin.email" className="text-ink-soft" />
              <input id="signin-email" name="email" type="email" autoComplete="email" required maxLength={MAX_LENGTH.email} className={input} /></label>
            {mode === "up" && (
              <label className="flex flex-col gap-2 text-sm"><T k="pages.signin.phone" className="text-ink-soft" />
                <input id="reg-phone" name="phone" type="tel" autoComplete="tel" maxLength={MAX_LENGTH.tel} className={input} /></label>
            )}
            <label className="flex flex-col gap-2 text-sm"><T k="pages.signin.password" className="text-ink-soft" />
              <input id="signin-password" name="password" type="password" autoComplete={mode === "in" ? "current-password" : "new-password"} required minLength={4} maxLength={MAX_LENGTH.name} className={input} /></label>
            {error && <T k="pages.signin.error" as="p" className="text-sm text-danger" />}
            <AccentButton type="submit" magnetic testid="signin-submit" className="mt-2">
              <Icon name={mode === "in" ? "login" : "account"} size={16} /><T k={`pages.${key}.submit`} />
            </AccentButton>
            <p className="text-sm text-ink-soft">
              <T k={`pages.${key}.other`} />{" "}
              <Link to={other} data-testid="auth-switch" className="inline-flex items-center gap-1.5 font-medium text-ink underline underline-offset-4"><Icon name={mode === "in" ? "account" : "login"} size={14} /><T k={`pages.${key}.other_link`} /></Link>
            </p>
          </form>
        )}

        <ul className="flex max-w-[26rem] flex-col gap-3 border-t border-line pt-6 text-sm text-ink">
          <li className="flex items-center gap-3"><Icon name="bookings" size={18} className="text-ink-soft" /><T k="pages.signin.perk_see" /></li>
          <li className="flex items-center gap-3"><Icon name="returns" size={18} className="text-ink-soft" /><T k="pages.signin.perk_cancel" /></li>
          <li className="flex items-center gap-3"><Icon name="fast" size={18} className="text-ink-soft" /><T k="pages.signin.perk_fast" /></li>
        </ul>
      </div>
    </div>
  );
}
