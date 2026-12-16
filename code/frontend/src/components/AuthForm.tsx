import { useRef, useState, type FormEvent, type InvalidEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { T } from "../editable";
import { signIn, signInWithPassword } from "../lib/session";
import { MAX_LENGTH } from "../lib/forms";
import {
  registerAccount,
  type AuthField,
  type AuthReason,
  type AuthResult,
} from "../lib/customer-sign-up-and-sign-in-accounts";
import AccentButton from "./AccentButton";
import Icon from "./Icon";

const input = "w-full appearance-none rounded-[var(--radius-sm)] border border-field bg-surface px-4 py-3 text-ink";
const PASSWORD_MAX = 72;
const PHONE_MAX = 30;

interface Refusal {
  reason: AuthReason;
  field?: AuthField;
}

function errorKey(reason: AuthReason, mode: "in" | "up"): string {
  switch (reason) {
    case "name":
      return "pages.signin.error_name";
    case "email":
      return "pages.signin.error_email";
    case "short":
      return "pages.signin.error_short";
    case "long":
      return "pages.signin.error_long";
    case "taken":
      return "pages.signin.error_taken";
    case "rate":
      return "pages.signin.error_rate";
    case "network":
      return mode === "in" ? "pages.signin.error_network_in" : "pages.signin.error_network_up";
    default:
      return "pages.signin.error";
  }
}

async function signInAtTheCustomersDoor(email: string, password: string): Promise<AuthResult> {
  const outcome = await signInWithPassword(email, password, "CUSTOMER");
  switch (outcome) {
    case "ok":
      return { ok: true };
    case "limited":
      return { ok: false, reason: "rate" };
    case "unreachable":
      return { ok: false, reason: "network" };
    default:
      return { ok: false, reason: "credentials", field: "email" };
  }
}

async function send(mode: "in" | "up", data: FormData): Promise<AuthResult> {
  const text = (name: string) => String(data.get(name) ?? "");
  try {
    return mode === "in"
      ? await signInAtTheCustomersDoor(text("email"), text("password"))
      : await registerAccount({ name: text("name"), email: text("email"), phone: text("phone"), password: text("password") });
  } catch {
    return { ok: false, reason: "network" };
  }
}

/**
 * The fields, the one warm button and the way to the other form. Sign-in leaves
 * the browser to check the fields; registration checks them itself so each
 * refusal can say what is wrong. What was typed stays in the form on a refusal.
 */
export default function AuthForm({ mode, next, other }: { mode: "in" | "up"; next: string; other: string }) {
  const key = mode === "in" ? "signin" : "register";
  const navigate = useNavigate();
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [sending, setSending] = useState(false);
  const invalid = (field: AuthField) => (refusal?.field === field ? true : undefined);
  // The browser trims a type=email value, so spaces alone arrive as "missing": only a field never typed in keeps the browser's own message.
  const typedInEmail = useRef(false);
  const emailMissing = (e: InvalidEvent<HTMLInputElement>) => {
    if (mode !== "in" || !typedInEmail.current || !e.currentTarget.validity.valueMissing) return;
    e.preventDefault();
    setRefusal({ reason: "credentials", field: "email" });
  };

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setSending(true);
    setRefusal(null);
    const result = await send(mode, new FormData(form));
    setSending(false);
    if (result.ok) {
      // Sign-in has already set the session; a new account is adopted here.
      if (result.account) signIn(result.account.email, result.account.name, result.account.role);
      navigate(next);
      return;
    }
    setRefusal({ reason: result.reason, field: result.field });
    const field = result.field && form.elements.namedItem(result.field);
    if (field instanceof HTMLElement) field.focus();
  }

  return (
    <form onSubmit={submit} noValidate={mode === "up"} aria-busy={sending} className="flex max-w-[26rem] flex-col gap-4">
      {mode === "up" && (
        <label className="flex flex-col gap-2 text-sm"><T k="pages.signin.name" className="text-ink-soft" />
          <input id="reg-name" name="name" autoComplete="name" required maxLength={MAX_LENGTH.name} aria-invalid={invalid("name")} aria-describedby={refusal?.field === "name" ? "auth-error" : undefined} className={input} /></label>
      )}
      <label className="flex flex-col gap-2 text-sm"><T k="pages.signin.email" className="text-ink-soft" />
        <input id="signin-email" name="email" type="email" autoComplete="email" required maxLength={MAX_LENGTH.email} onInput={(e) => { typedInEmail.current = !String((e.nativeEvent as InputEvent).inputType ?? "").startsWith("delete"); }} onInvalid={emailMissing} aria-invalid={invalid("email")} aria-describedby={refusal?.field === "email" ? "auth-error" : undefined} className={input} /></label>
      {mode === "up" && (
        <label className="flex flex-col gap-2 text-sm"><T k="pages.signin.phone" className="text-ink-soft" />
          <input id="reg-phone" name="phone" type="tel" autoComplete="tel" maxLength={PHONE_MAX} className={input} /></label>
      )}
      <label className="flex flex-col gap-2 text-sm"><T k="pages.signin.password" className="text-ink-soft" />
        <input id="signin-password" name="password" type="password" autoComplete={mode === "in" ? "current-password" : "new-password"} required minLength={mode === "up" ? 8 : undefined} maxLength={PASSWORD_MAX} aria-invalid={invalid("password")} aria-describedby={refusal?.field === "password" ? "auth-error" : undefined} className={input} /></label>
      {refusal && <p id="auth-error" role="alert" className="text-sm text-danger"><T k={errorKey(refusal.reason, mode)} /></p>}
      <AccentButton type="submit" magnetic testid="signin-submit" disabled={sending} className="mt-2">
        <Icon name={mode === "in" ? "login" : "account"} size={16} /><T k={sending ? "pages.signin.sending" : `pages.${key}.submit`} />
      </AccentButton>
      <p className="text-sm text-ink-soft">
        <T k={`pages.${key}.other`} />{" "}
        <Link to={other} data-testid="auth-switch" className="inline-flex items-center gap-1.5 font-medium text-ink underline underline-offset-4"><Icon name={mode === "in" ? "account" : "login"} size={14} /><T k={`pages.${key}.other_link`} /></Link>
      </p>
    </form>
  );
}
