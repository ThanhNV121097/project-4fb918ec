/**
 * The mock of the auth endpoints, until the backend lands: the answers
 * POST /v1/auth/sign-in, POST /v1/auth/sign-out and GET /v1/auth/me give
 * (docs/architecture/services.md §3.2–3.4), as plain data. The only importer
 * is src/lib/session.ts. Demo accounts, both with the password below:
 * owner@sentrangspa.vn (admin) and khach@example.com (customer).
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

const PASSWORD = "demo1234";
const ACCOUNTS: AuthUser[] = [
  { email: "owner@sentrangspa.vn", name: "Owner", phone: "", role: "admin" },
  { email: "khach@example.com", name: "Khách", phone: "", role: "customer" },
];

// The browser keeps the demo session here; the real one is an HttpOnly cookie.
const KEY = "agentteam:session";
const LIMIT = 20;
let attempts = 0;

function load(): AuthUser | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<AuthUser> | null;
    const email = typeof v?.email === "string" ? v.email.trim() : "";
    if (!email) return null;
    const name = typeof v?.name === "string" ? v.name.trim() : "";
    const role = typeof v?.role === "string" ? v.role.trim().toLowerCase() : "";
    return { email, name: name || email.split("@")[0], phone: "", role };
  } catch {
    return null;
  }
}

/** Keeps (or, with null, drops) the demo session. */
export function keepUser(user: AuthUser | null): void {
  try {
    if (user) localStorage.setItem(KEY, JSON.stringify(user));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage refused: the demo session lasts this page only.
  }
}

export async function fetchMe(): Promise<AuthUser | null> {
  return load();
}

export async function postSignIn(body: { email: string; password: string; door: Door }): Promise<SignInOutcome> {
  attempts += 1;
  if (attempts > LIMIT) return { kind: "limited" };
  const user = ACCOUNTS.find((a) => a.email === body.email.trim().toLowerCase());
  if (!user || body.password !== PASSWORD) return { kind: "invalid" };
  if (body.door === "OWNER" && user.role !== "admin") return { kind: "not_admin" };
  keepUser(user);
  return { kind: "ok", user };
}

export async function postSignOut(): Promise<void> {
  keepUser(null);
}
