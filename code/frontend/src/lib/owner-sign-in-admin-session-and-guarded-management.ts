/**
 * The auth endpoints (docs/architecture/services.md §3.2–3.4): sign in, sign
 * out and who am I. The session is an HttpOnly cookie the browser carries by
 * itself, so nothing here reads or keeps a token. The only importer is
 * src/lib/session.ts.
 */

export type Door = "OWNER" | "CUSTOMER";

/** The body of a successful sign-in and of /me: never a password or a hash. */
export interface AuthUser {
  email: string;
  name: string;
  phone: string;
  role: string;
}

export type SignInOutcome =
  | { kind: "ok"; user: AuthUser }
  | { kind: "invalid" }
  | { kind: "not_admin" }
  | { kind: "limited" };

const base = ((import.meta.env.VITE_API_URL as string | undefined) ?? "/api").replace(/\/+$/, "");

function isUser(v: unknown): v is AuthUser {
  const u = v as Partial<AuthUser> | null;
  return !!u && typeof u.email === "string" && typeof u.name === "string" && typeof u.role === "string";
}

async function userFrom(res: Response): Promise<AuthUser> {
  const body: unknown = await res.json();
  if (!isUser(body)) throw new Error("unreadable sign-in answer");
  return { email: body.email, name: body.name, phone: typeof body.phone === "string" ? body.phone : "", role: body.role };
}

/** Who is signed in: the user, or null for a guest (401). Anything else throws. */
export async function fetchMe(): Promise<AuthUser | null> {
  const res = await fetch(`${base}/v1/auth/me`, { credentials: "include" });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`auth/me answered ${res.status}`);
  return userFrom(res);
}

/**
 * A refusal is an outcome the form words; an unreachable or failing server
 * throws, which the caller shows as "We could not sign you in".
 */
export async function postSignIn(body: { email: string; password: string; door: Door }): Promise<SignInOutcome> {
  const res = await fetch(`${base}/v1/auth/sign-in`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.ok) return { kind: "ok", user: await userFrom(res) };
  if (res.status === 401) return { kind: "invalid" };
  if (res.status === 429) return { kind: "limited" };
  if (res.status === 403) {
    const answer = (await res.json().catch(() => null)) as { error?: { details?: { code?: string }[] } } | null;
    if (answer?.error?.details?.some((d) => d.code === "NOT_AN_ADMIN")) return { kind: "not_admin" };
  }
  throw new Error(`auth/sign-in answered ${res.status}`);
}

/** Ends the session on the server. Never throws: the caller is a guest either way. */
export async function postSignOut(): Promise<void> {
  try {
    await fetch(`${base}/v1/auth/sign-out`, { method: "POST", credentials: "include" });
  } catch {
    // Unreachable: the page still drops to the guest state.
  }
}
