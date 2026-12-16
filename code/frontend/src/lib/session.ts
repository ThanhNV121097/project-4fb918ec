import { useSyncExternalStore } from "react";
import {
  fetchMe, postSignIn, postSignOut, type AuthUser, type Door,
} from "./owner-sign-in-admin-session-and-guarded-management";

/**
 * Who is signed in, as the server says. The one place the site reads it:
 *
 *   useSession()          the visitor signed in, or null. Every component
 *                         that reads it draws again the moment it changes.
 *   useSessionReady()     false until the first answer about the visitor is
 *                         in, so a guarded area waits instead of sending a
 *                         signed-in owner to the door on a reload.
 *   signInWithPassword()  the sign-in forms' call: resolves to what happened.
 *   signIn(email, name?, role?)  takes a user the server has just confirmed
 *                         (the customer pages call it after registering) as
 *                         the visitor, in memory only.
 *   signOut()             ends the session.
 *   useRole(), allowed()  the role the visitor acts as, and whether it may
 *                         enter an area.
 *
 * Nothing is kept here in browser storage: the session is a cookie the page
 * cannot read, and /v1/auth/me says who it belongs to.
 */

export interface Session {
  email: string;
  name: string;
  /** "customer" or "admin", from the server. The browser's gate is a courtesy; the server repeats every check. */
  role?: string;
}

export type SignInResult = "ok" | "invalid" | "customer" | "limited" | "unreachable";

let state: { session: Session | null; ready: boolean } = { session: null, ready: false };
const listeners = new Set<() => void>();

function set(session: Session | null) {
  state = { session, ready: true };
  listeners.forEach((l) => l());
}

function toSession(user: AuthUser | null): Session | null {
  if (!user) return null;
  const session: Session = { email: user.email, name: user.name || user.email };
  if (user.role) session.role = user.role.trim().toLowerCase();
  return session;
}

// A 401 from /me is a guest, and so is a failure to ask: a guest sees the door.
if (typeof window !== "undefined") {
  fetchMe().then((u) => set(toSession(u)), () => set(null));
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  return () => { listeners.delete(onChange); };
}

/** The visitor signed in, or null. */
export function useSession(): Session | null {
  return useSyncExternalStore(subscribe, () => state.session, () => null);
}

/** Whether the server has said yet who is signed in. */
export function useSessionReady(): boolean {
  return useSyncExternalStore(subscribe, () => state.ready, () => false);
}

/**
 * Signs in with a password at one of the two doors. Never throws: a refusal
 * and an unreachable server are answers the form words differently.
 */
export async function signInWithPassword(email: string, password: string, door: Door): Promise<SignInResult> {
  try {
    const out = await postSignIn({ email, password, door });
    if (out.kind === "ok") {
      set(toSession(out.user));
      return "ok";
    }
    return out.kind === "not_admin" ? "customer" : out.kind;
  } catch {
    return "unreachable";
  }
}

/** Takes a user the server has just confirmed as the visitor; nothing is stored. */
export function signIn(email: string, name?: string, role?: string): void {
  const address = email.trim();
  if (!address) return;
  const user: AuthUser = { email: address, name: name?.trim() || address.split("@")[0], phone: "", role: role?.trim().toLowerCase() ?? "" };
  set(toSession(user));
}

/** Ends the session, here and on the server, whether or not the server answers. */
export function signOut(): void {
  void postSignOut().catch(() => undefined).finally(() => set(null));
}

/**
 * The role the visitor acts as, lowercased, or "" when nobody is signed in.
 */
export function useRole(): string {
  return useSession()?.role ?? "";
}

/**
 * Whether the visitor may enter an area open to `roles`.
 *
 * An empty list is open to anyone signed in. Nobody signed in is never
 * allowed: a role check is not a sign-in check.
 */
export function allowed(session: Session | null, roles?: readonly string[]): boolean {
  if (!session) return false;
  if (!roles || roles.length === 0) return true;
  const role = session.role ?? "";
  return roles.some((r) => r.trim().toLowerCase() === role);
}
