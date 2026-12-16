/**
 * Mock of POST /v1/auth/register and POST /v1/auth/sign-in (door CUSTOMER),
 * shaped like docs/architecture/services.md §3.1–3.2: the reply carries the
 * account (email, name, role) or the reason it was refused. Deleted when the
 * API lands; AuthForm is its only caller.
 */

export type AuthField = "name" | "email" | "password";
export type AuthReason = "name" | "email" | "short" | "taken" | "credentials" | "rate" | "network";

export interface Account {
  email: string;
  name: string;
  role: string;
}

export type AuthResult = { ok: true; account: Account } | { ok: false; reason: AuthReason; field?: AuthField };

const LIMIT = 20;
const accounts = new Map<string, Account & { password: string }>([
  ["linh.tran@example.com", { email: "linh.tran@example.com", name: "Linh Trần", role: "customer", password: "lotus2026" }],
  ["linh@example.com", { email: "linh@example.com", name: "Linh", role: "customer", password: "lotus2026" }],
  ["owner@sentrangspa.vn", { email: "owner@sentrangspa.vn", name: "Owner", role: "admin", password: "owner-2019" }],
]);
const attempts = { register: 0, signIn: 0 };

function offline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function refused(reason: AuthReason, field?: AuthField): AuthResult {
  return { ok: false, reason, field };
}

export async function registerAccount(input: { name: string; email: string; phone: string; password: string }): Promise<AuthResult> {
  if (offline()) return refused("network");
  if (++attempts.register > LIMIT) return refused("rate");
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  if (!name || name.length > 100) return refused("name", "name");
  if (!/^[^@\s]+@[^@\s]+$/.test(email)) return refused("email", "email");
  if (input.password.length < 8) return refused("short", "password");
  if (accounts.has(email)) return refused("taken", "email");
  const account: Account = { email, name, role: "customer" };
  accounts.set(email, { ...account, password: input.password });
  return { ok: true, account };
}

export async function signInAccount(input: { email: string; password: string }): Promise<AuthResult> {
  if (offline()) return refused("network");
  if (++attempts.signIn > LIMIT) return refused("rate");
  const found = accounts.get(input.email.trim().toLowerCase());
  if (!found || found.password !== input.password) return refused("credentials", "email");
  return { ok: true, account: { email: found.email, name: found.name, role: found.role } };
}
