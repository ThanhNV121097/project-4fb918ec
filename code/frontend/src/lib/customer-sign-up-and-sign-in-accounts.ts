/**
 * POST /v1/auth/register (docs/architecture/services.md §3.1). The answer is
 * the account or the reason the form words; the session is the HttpOnly cookie
 * the server sets, so nothing here reads or keeps a token. Sign-in at the
 * customer's door is src/lib/session.ts's signInWithPassword, not repeated here.
 */

export type AuthField = "name" | "email" | "password";
export type AuthReason = "name" | "email" | "short" | "long" | "taken" | "credentials" | "rate" | "network";

export interface Account {
  email: string;
  name: string;
  phone: string;
  role: string;
}

export type AuthResult =
  | { ok: true; account?: Account }
  | { ok: false; reason: AuthReason; field?: AuthField };

const base = ((import.meta.env.VITE_API_URL as string | undefined) ?? "/api").replace(/\/+$/, "");

function refused(reason: AuthReason, field?: AuthField): AuthResult {
  return { ok: false, reason, field };
}

interface ErrorBody {
  error?: { details?: { field?: string; code?: string }[] };
}

function refusalFor(status: number, body: ErrorBody | null): AuthResult {
  if (status === 429) return refused("rate");
  if (status === 409) return refused("taken", "email");
  if (status !== 422) return refused("network");
  const first = body?.error?.details?.[0];
  switch (first?.field) {
    case "name":
      return refused("name", "name");
    case "email":
      return refused("email", "email");
    case "password":
      return first.code === "TOO_LONG" ? refused("long", "password") : refused("short", "password");
    default:
      return refused("network");
  }
}

/** Creates a customer account and signs it in. Never sends a role: the server decides it. */
export async function registerAccount(input: { name: string; email: string; phone: string; password: string }): Promise<AuthResult> {
  const { name, email, phone, password } = input;
  let res: Response;
  try {
    res = await fetch(`${base}/v1/auth/register`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, phone, password }),
    });
  } catch {
    return refused("network");
  }
  const body: unknown = await res.json().catch(() => null);
  if (res.status !== 201) return refusalFor(res.status, body as ErrorBody | null);
  const a = body as Partial<Account> | null;
  if (!a || typeof a.email !== "string" || typeof a.name !== "string" || typeof a.role !== "string") return refused("network");
  return { ok: true, account: { email: a.email, name: a.name, phone: typeof a.phone === "string" ? a.phone : "", role: a.role } };
}
