/**
 * The API client behind src/data/index.ts: what a request to the records'
 * API looks like, how a refusal reads, and the two walk modes that change what
 * the records look like. No React and no cache here — src/data/index.ts holds
 * those.
 *
 * Every request goes to `${base}/v1/...`, the base being
 * import.meta.env.VITE_API_URL ?? "/api"; the edge removes /api before the
 * backend sees it.
 */
import schemaFile from "../data/schema.json";
import type { Collection, Filter, Query, Row } from "../data";
import { track } from "./first-data";

const schema = schemaFile as { collections: Record<string, Collection> };

const apiBase = ((import.meta.env.VITE_API_URL ?? "/api") as string).replace(/\/+$/, "");

const endpoint = (path: string) => `${apiBase}/v1/${path}`;

const UNREACHABLE = "The server could not be reached. Check your connection and try again.";

/** A walk mode, switched on in localStorage by the walk. */
export function flag(name: string): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(name) === "1";
  } catch {
    return false;
  }
}

export const longData = () => flag("agentteam:long-data");

/** The long-data pass's filler (stretched, below). */
export const LONG_WORD = "Supercalifragilisticexpialidocious";
const LONG_TAIL = ` ${LONG_WORD} with a far longer name than this place was drawn for, and more words after it`;

/**
 * THE WALK'S LONG-DATA PASS (apprun/uiwalk_checks_long.go). The design's
 * records are the examples it was drawn around; the owner's are not. With
 * `agentteam:long-data` in localStorage every text a record shows is made as
 * long as its field allows, with one word too long for any line, so the walk
 * can see what a long name does to a card, a table and a page.
 */
export function stretched(all: Record<string, Row[]>): Record<string, Row[]> {
  const out: Record<string, Row[]> = {};
  for (const [name, rows] of Object.entries(all)) {
    const fields = (schema.collections[name]?.fields ?? []).filter((f) =>
      (f.type === "text" || f.type === "longtext") && !f.hidden && !f.options && !f.key.startsWith("_") &&
      !f.key.endsWith("_at") && f.key !== "id");
    out[name] = rows.map((row) => {
      const next: Row = { ...row };
      for (const f of fields) {
        const v = row[f.key];
        if (typeof v !== "string" || !v.trim() || /^(\/|https?:|#|var\()/.test(v)) continue;
        const limit = Math.min(f.max ?? (f.type === "longtext" ? 600 : 200), f.type === "longtext" ? 600 : 200);
        let long = v + LONG_TAIL;
        while (long.length < limit) long += LONG_TAIL;
        next[f.key] = long.slice(0, limit);
      }
      return next;
    });
  }
  return out;
}

/** Why a request was refused, in the server's own words. */
export class ApiError extends Error {
  status: number;
  code: string;
  details: { field?: string; code?: string; message?: string }[];

  constructor(status: number, body: unknown) {
    const e = (body as { error?: { code?: string; message?: string; details?: ApiError["details"] } } | null)?.error;
    const details = Array.isArray(e?.details) ? e.details : [];
    const said = details.map((d) => d.message).filter(Boolean).join(" ");
    super(said || e?.message || `The server answered ${status}.`);
    this.name = "ApiError";
    this.status = status;
    this.code = e?.code ?? "";
    this.details = details;
  }
}

export interface Answer {
  status: number;
  body: unknown;
}

/** The one function every read goes through, so the first load can wait for it. */
export function getJson(path: string, signal?: AbortSignal): Promise<Answer> {
  const request = fetch(endpoint(path), { credentials: "include", signal, headers: { Accept: "application/json" } })
    .then(async (res): Promise<Answer> => ({ status: res.status, body: await res.json().catch(() => null) }))
    .catch((e: unknown) => {
      if (e instanceof DOMException && e.name === "AbortError") throw e;
      throw new Error(UNREACHABLE);
    });
  return track(request);
}

/** A write, with the session. A refusal throws the server's message. */
export async function send<T>(method: string, path: string, body?: unknown, form?: FormData): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let res: Response;
  try {
    res = await fetch(endpoint(path), {
      method,
      credentials: "include",
      headers,
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
  } catch {
    throw new Error(UNREACHABLE);
  }
  const text = res.status === 204 ? "" : await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) throw new ApiError(res.status, data);
  return data as T;
}

/** A value that filters nothing: "", an empty list, a range with neither end. */
function isEmpty(v: Filter | undefined): boolean {
  if (v === undefined || v === null || v === "") return true;
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === "object") {
    const r = v as { from?: string | number; to?: string | number };
    return !given(r.from) && !given(r.to);
  }
  return false;
}

function given(edge: string | number | undefined): boolean {
  return edge !== undefined && edge !== "";
}

/** The whole query as the server reads it: the database filters, searches and orders. */
export function parameters(query: Query, page: number, size: number): string {
  const p = new URLSearchParams();
  for (const [key, v] of Object.entries(query.where ?? {})) {
    if (isEmpty(v)) continue;
    if (Array.isArray(v)) {
      for (const one of v) p.append(key, String(one));
    } else if (typeof v === "object") {
      const r = v as { from?: string | number; to?: string | number };
      if (given(r.from)) p.set(`${key}_from`, String(r.from));
      if (given(r.to)) p.set(`${key}_to`, String(r.to));
    } else {
      p.set(key, String(v));
    }
  }
  if (query.q?.trim()) p.set("q", query.q.trim());
  if (query.search?.length) p.set("search", query.search.join(","));
  if (query.sort) p.set("sort", query.sort);
  p.set("page", String(page));
  p.set("limit", String(size));
  return p.toString();
}
