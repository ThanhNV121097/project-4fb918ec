/**
 * THE WAY INTO THE MANAGEMENT AREA.
 *
 * An address, a password, one button — as a real <form>, so Enter in either
 * field signs in, with a password field that is a password field.
 *
 *   <SignInForm to="/admin" />          the form alone, wherever you put it
 *   <SignInPage title=… to="/admin" />  the whole screen, for when you do not
 *
 * The form signs in at the owner's door (src/lib/session.ts): the server
 * decides who may enter, and what it refuses is worded here. A wrong address
 * and a wrong password read the same, so the form never says which was wrong.
 */
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useContent } from "../../editable";
import { Button, Field, Input } from "./index";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { allowed, signInWithPassword, useSession, type SignInResult } from "../../lib/session";

type Refusal = Exclude<SignInResult, "ok">;

/** The form alone: no card, no screen. Carries the management palette with
 *  it, so it is right wherever a design places it. `roles` are who may
 *  continue straight in when already signed in. */
export function SignInForm({ to = "/", roles, note }: {
  to?: string;
  roles?: readonly string[];
  note?: React.ReactNode;
}) {
  const navigate = useNavigate();
  const session = useSession();
  const words: Record<Refusal, string> = {
    invalid: useContent("pages.admin.signin.error_invalid"),
    customer: useContent("pages.admin.signin.error_customer"),
    limited: useContent("pages.admin.signin.error_limited"),
    unreachable: useContent("pages.admin.signin.error_unreachable"),
  };
  const guestsLink = useContent("pages.admin.signin.error_customer_link");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!email.trim()) {
      setError("An email address is needed");
      return;
    }
    setBusy(true);
    setRefusal(null);
    const result = await signInWithPassword(email, password, "OWNER");
    setBusy(false);
    if (result === "ok") {
      navigate(to);
      return;
    }
    setPassword("");
    setRefusal(result);
  }

  return (
    <div data-dashboard="true" className="bg-transparent">
      <form onSubmit={submit} className="grid gap-5">
        <Field label="Email" error={error}>
          <Input type="email" autoComplete="username" placeholder="you@example.com" value={email}
            onChange={(e) => { setEmail(e.target.value); setError(""); }} />
        </Field>
        <Field label="Password">
          <Input type="password" autoComplete="current-password" value={password}
            onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {refusal && (
          <p role="alert" className="text-sm text-danger">
            {words[refusal]}
            {refusal === "customer" && (
              <> <Link to="/sign-in" className="font-medium underline underline-offset-4">{guestsLink}</Link></>
            )}
          </p>
        )}
        <Button kind="primary" type="submit" disabled={busy} className="h-9 w-full">Sign in</Button>
      </form>
      {note && <p className="mt-4 text-center text-sm text-ink-soft">{note}</p>}
      {session && allowed(session, roles) && (
        <p className="mt-4 text-center text-sm text-ink-soft">
          Signed in as {session.email}.{" "}
          <button type="button" onClick={() => navigate(to)} className="font-medium text-ink underline underline-offset-4">
            Continue
          </button>
        </p>
      )}
    </div>
  );
}

export default function SignInPage({ title, description, to = "/", roles, note, brand }: {
  title: string;
  /** One line under the title: what this area is. */
  description?: string;
  /** Where signing in lands. The area's overview. */
  to?: string;
  /** Who may continue straight in when already signed in. */
  roles?: readonly string[];
  /** A line under the button: who this area is for, who to ask for access. */
  note?: React.ReactNode;
  brand?: React.ReactNode;
}) {
  return (
    <div data-dashboard="true" className="flex min-h-svh flex-col items-center justify-center gap-6 bg-ground p-6 font-body md:p-10">
      <div className="flex w-full max-w-sm flex-col gap-6">
        {brand && <div className="flex items-center justify-center gap-2 font-medium text-ink">{brand}</div>}
        <Card className="shadow-xs">
          <CardHeader className="text-center">
            <CardTitle className="font-body text-xl">{title}</CardTitle>
            {description && <CardDescription>{description}</CardDescription>}
          </CardHeader>
          <CardContent>
            <SignInForm to={to} roles={roles} note={note} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
