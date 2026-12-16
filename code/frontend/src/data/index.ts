/**
 * The site's records — treatments, kinds of care, therapists, plans, reviews,
 * the gallery, questions, the booking rules, bookings — read from and written
 * to the API, described in schema.json. Words that are not records stay in
 * content.json.
 *
 * Components read records ONLY through these hooks and change them ONLY
 * through saveRecord / deleteRecord / uploadPicture, so the site, the
 * management area and the database show the same record. Every request goes
 * to `${base}/v1/...`, the base being import.meta.env.VITE_API_URL ?? "/api"
 * (the edge removes /api before the backend sees it):
 *
 *   GET  <base>/v1/<name>?page=&limit=&sort=&q=&search=&<field>=<value>
 *        → { items, total, page, limit } — <field>=a&<field>=b is "any of",
 *        <field>_from / <field>_to a range, q the search with accents and
 *        case ignored. `total` is every match, never the page.
 *   GET  <base>/v1/<name>/<id>      → the record
 *   POST / PUT / DELETE the same    → a write, with the session cookie
 *   POST <base>/v1/uploads          → { url }
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import schemaFile from "./schema.json";
import { track } from "../lib/first-data";

/** Where a record came from: the owner's own data, a page on the web, or an assumption. */
export type Source = "owner" | "assumed" | `web:${string}`;

export interface Row {
  id: string;
  _source?: Source;
  [field: string]: unknown;
}

export interface Field {
  key: string;
  label?: string;
  /** text | longtext | number | price | image | url | bool | ref:<collection> | list */
  type: string;
  currency?: string;
  /**
   * A closed set of values — a status, a size, a kind: ["draft", "live"], or
   * [["draft", "Draft"], ["live", "On sale"]] where the label differs. The
   * management area draws it as a list to choose from and a badge in a table,
   * instead of a box to type "live" into.
   */
  options?: readonly (string | readonly [string, string])[];
  /** A value only the design reads — a swatch token, a layout hint. Never
   *  shown on a management form: it is not the owner's content. */
  hidden?: boolean;
  /** Which tab of the record's page the field sits on. */
  section?: string;
  /** Saving is refused while this is empty. */
  required?: boolean;
  /** The most characters a text value may hold. The form stops typing there
   *  and the backend refuses longer; without it the type's own cap applies
   *  (src/lib/forms.ts MAX_LENGTH). */
  max?: number;
  /** One line under the control, for what a label cannot say. */
  hint?: string;
  /** Shown on the management form and never typed into: what the site works
   *  out (an order's total), what happened (when it was placed). A total the
   *  owner can retype is a total that no longer adds up. */
  readonly?: boolean;
}

export interface Collection {
  label?: string;
  fields: Field[];
}

export const schema = schemaFile as { collections: Record<string, Collection> };

/** The long-data pass's filler (stretched, below). Declared before anything
 *  that reads it: read before its line, a const is a ReferenceError, and the
 *  site would fail to start in the one mode meant to test it. */
export const LONG_WORD = "Supercalifragilisticexpialidocious";
const LONG_TAIL = ` ${LONG_WORD} with a far longer name than this place was drawn for, and more words after it`;

/** The API's base: the deployment's own address, else /api on this host. */
const apiBase = ((import.meta.env.VITE_API_URL ?? "/api") as string).replace(/\/+$/, "");

const endpoint = (path: string) => `${apiBase}/v1/${path}`;

const UNREACHABLE = "The server could not be reached. Check your connection and try again.";

/**
 * THE WALK'S LONG-DATA PASS (apprun/uiwalk_checks_long.go). The design's
 * records are the examples it was drawn around; the owner's are not. With
 * `agentteam:long-data` in localStorage every text a record shows is made as
 * long as its field allows, with one word too long for any line, so the walk
 * can see what a long name does to a card, a table and a page.
 */

function flag(name: string): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(name) === "1";
  } catch {
    return false;
  }
}

function longData(): boolean {
  return flag("agentteam:long-data");
}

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

/*
 * What every hook watches: a counter that moves when a record lands in the
 * cache, a write finishes or the slow-data wait ends. Subscribers re-render
 * and read what they need from the module.
 */
const listeners = new Set<() => void>();
let stamp = 0;

function notify() {
  stamp += 1;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

const snapshot = () => stamp;

/**
 * THE WALK'S SLOW-DATA PASS (apprun/uiwalk_checks_shift.go). On the published
 * site the records come from the API a second after the page is drawn, and
 * whatever the page drew in the meantime is moved when they land. With
 * `agentteam:slow-data` in localStorage every hook answers as the API will at
 * first — nothing, and loading — for SLOW_DATA_MS, so the walk can measure how
 * far the page moves.
 */
export const SLOW_DATA_MS = 1200;

let arrived = !flag("agentteam:slow-data");
if (!arrived) {
  // A request like the API's, so the first load waits for it as it would
  // for the real one (src/lib/first-data.ts).
  void track(new Promise<void>((resolve) => window.setTimeout(() => {
    arrived = true;
    notify();
    resolve();
  }, SLOW_DATA_MS)));
}

/* ------------------------------------------------------------------ cache */

const EMPTY: Row[] = [];
/** What the API has answered, by collection: how a record's id becomes its name. */
const cache = new Map<string, Row[]>();
/** How many writes a collection has seen: a hook asks again when it moves. */
const versions = new Map<string, number>();
/** The write-version at which the whole collection was last asked for. */
const askedAt = new Map<string, number>();
const asking = new Set<string>();

const versionOf = (name: string) => versions.get(name) ?? 0;

function remember(name: string, rows: Row[]) {
  const byId = new Map((cache.get(name) ?? []).map((r) => [r.id, r]));
  for (const r of rows) byId.set(r.id, r);
  cache.set(name, [...byId.values()]);
  notify();
}

function forget(name: string, id: string) {
  cache.set(name, (cache.get(name) ?? []).filter((r) => r.id !== id));
}

/** A write finished: every hook reading the collection asks again. */
function changed(name: string) {
  versions.set(name, versionOf(name) + 1);
  notify();
}

/** The Studio's unsaved edits and the unit tests: replaces what is cached. */
export function setCollection(name: string, rows: Row[]) {
  cache.set(name, rows);
  askedAt.set(name, versionOf(name));
  notify();
}

/**
 * Reading a collection's key asks the API for it once per write, silently:
 * the management area's nameIn() and fieldsOf() read this synchronously and a
 * category's id must become its name without a component asking for it.
 * Only the collections the schema describes are ever asked for.
 */
function ensure(name: string) {
  if (!arrived || !(name in schema.collections) || asking.has(name) || askedAt.get(name) === versionOf(name)) return;
  askedAt.set(name, versionOf(name));
  asking.add(name);
  void getJson(`${name}?limit=100`)
    .then((res) => {
      if (res.status >= 200 && res.status < 300) {
        const items = (res.body as { items?: Row[] } | null)?.items;
        if (Array.isArray(items)) cache.set(name, items);
      }
    })
    .catch(() => undefined)
    .finally(() => {
      asking.delete(name);
      notify();
    });
}

/** Every collection's records the API has answered, readable without a hook. */
export function collections(): Record<string, Row[]> {
  const out: Record<string, Row[]> = {};
  for (const name of new Set([...Object.keys(schema.collections), ...cache.keys()])) {
    Object.defineProperty(out, name, {
      enumerable: true,
      get: () => {
        ensure(name);
        return cache.get(name) ?? EMPTY;
      },
    });
  }
  return out;
}

/* ------------------------------------------------------------------ requests */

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

interface Answer {
  status: number;
  body: unknown;
}

/** The one function every read goes through, so the first load can wait for it. */
function getJson(path: string, signal?: AbortSignal): Promise<Answer> {
  const request = fetch(endpoint(path), { credentials: "include", signal, headers: { Accept: "application/json" } })
    .then(async (res): Promise<Answer> => ({ status: res.status, body: await res.json().catch(() => null) }))
    .catch((e: unknown) => {
      if (e instanceof DOMException && e.name === "AbortError") throw e;
      throw new Error(UNREACHABLE);
    });
  return track(request);
}

interface Page {
  items: Row[];
  total: number;
  page: number;
  limit: number;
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
function parameters(query: Query, page: number, size: number): string {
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

async function fetchPage(name: string, query: Query, page: number, size: number, signal?: AbortSignal): Promise<Page> {
  const res = await getJson(`${name}?${parameters(query, page, size)}`, signal);
  if (res.status < 200 || res.status >= 300) throw new ApiError(res.status, res.body);
  const body = (res.body ?? {}) as Partial<Page>;
  let items = Array.isArray(body.items) ? body.items : [];
  if (longData()) items = stretched({ [name]: items })[name];
  remember(name, items);
  return { items, total: body.total ?? items.length, page: body.page ?? page, limit: body.limit ?? size };
}

function asError(e: unknown): Error {
  return e instanceof Error ? e : new Error(String(e));
}

/* ------------------------------------------------------------------ writes */

/*
 * THE ONE WAY the management area changes a record or keeps a file: the web,
 * the admin and the database stay one because every page reads through the
 * hooks below and every save goes through these three. After a write every
 * hook reading that collection asks again.
 */

let made = 0;

/** A temporary key for a record that has no id yet; the server makes the real one. */
export function newId(collection: string): string {
  made += 1;
  return `${collection}-${Date.now().toString(36)}-${made}`;
}

async function send<T>(method: string, path: string, body?: unknown, form?: FormData): Promise<T> {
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

/** Adds a record (no id) or changes one (its id). Answers the record as stored. */
export async function saveRecord(name: string, row: Row): Promise<Row> {
  const { id, ...rest } = row;
  const saved = id
    ? await send<Row>("PUT", `${name}/${encodeURIComponent(id)}`, row)
    : await send<Row>("POST", name, rest);
  remember(name, [saved]);
  changed(name);
  return saved;
}

export async function deleteRecord(name: string, id: string): Promise<void> {
  await send<void>("DELETE", `${name}/${encodeURIComponent(id)}`);
  forget(name, id);
  changed(name);
}

/** Keeps a picture and answers the URL a record stores for it. */
export async function uploadPicture(file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  const saved = await send<{ url: string }>("POST", "uploads", undefined, form);
  return saved.url;
}

/* ------------------------------------------------------------------ reading */

/**
 * One condition on a field. A plain value is an exact match; a list is "any
 * of" (a status filter with three boxes ticked); a range is from/to
 * inclusive, for dates and prices.
 *
 * An empty value — "", an empty list, a range with neither end — filters
 * nothing. A filter the person has not set yet must not empty the table.
 */
export type Filter =
  | string
  | number
  | boolean
  | readonly (string | number)[]
  | { from?: string | number; to?: string | number };

export interface Query {
  /** Records whose field matches, e.g. { category: "iphone", status: ["pending", "rejected"] }. */
  where?: Record<string, Filter | undefined>;
  /** Free text, matched against `search` fields — accents and case ignored. */
  q?: string;
  /** Which fields `q` searches. Every text field when not given. */
  search?: readonly string[];
  /** "price" ascending, "-created_at" descending. */
  sort?: string;
  /**
   * The page to return, 1-based. Given, `items` is THAT page alone — the
   * shape a table needs. Left out, `items` grows with loadMore(), which is
   * what a catalogue's "Show more" needs.
   */
  page?: number;
  /** How many a page holds. */
  pageSize?: number;
}

interface Loaded {
  key: string;
  items: Row[];
  total: number;
  limit: number;
  page: number;
  loading: boolean;
  error: Error | null;
}

/**
 * A page at a time: `items` grows by `pageSize` with each `loadMore()` — wire
 * it to a "Show more" button or an IntersectionObserver for lazy loading.
 *
 * Returns { items, total, pages, page, hasMore, loading, error, loadMore }:
 * - `items` — the page asked for, or the records loaded so far;
 * - `total` — how many records match in all, loaded or not. A count the
 *   visitor reads ("24 products", "1–20 of 137") is `total`, never
 *   `items.length`, which is only the page;
 * - `pages` — how many pages those matches make;
 * - `page` — the page `items` holds, clamped into range: a filter narrowed
 *   while standing on page 7 shows the last page, not an empty table.
 *
 * Pass `page` for a dashboard list — a table's footer is "1–20 of 137" with
 * numbers to click — and leave it out for a catalogue, where `loadMore()`
 * appends the next page to the ones already shown. Filters, search and order
 * are asked of the server with every page: nothing is filtered in the browser.
 */
// T is the record's shape as the page reads it. Any shape with an id will do —
// an interface included: `T extends Row` asked for Row's index signature,
// which no interface has, and a design turn spent 24 builds on the error.
export function useCollection<T extends { id: string } = Row>(name: string, query: Query = {}) {
  useSyncExternalStore(subscribe, snapshot);
  const ready = arrived;
  const version = versionOf(name);
  const size = Math.min(Math.max(1, Math.floor(query.pageSize ?? 12)), 100);
  const table = query.page !== undefined;
  const wanted = table ? Math.max(1, Math.floor(query.page ?? 1)) : 1;
  const key = JSON.stringify([name, query.where ?? {}, query.q ?? "", query.search ?? null, query.sort ?? "", size]);

  const latest = useRef(query);
  const held = useRef({ key, pages: 1 });
  const busy = useRef(false);
  const [state, setState] = useState<Loaded>({ key, items: [], total: 0, limit: size, page: wanted, loading: true, error: null });

  useEffect(() => {
    latest.current = query;
  });

  useEffect(() => {
    if (!ready) return;
    const ctl = new AbortController();
    const same = held.current.key === key;
    if (!same) held.current = { key, pages: 1 };
    const count = table ? 1 : held.current.pages;
    setState((s) => ({ ...s, key, items: same ? s.items : [], loading: true }));
    void (async () => {
      try {
        let page = wanted;
        let first = await fetchPage(name, latest.current, page, size, ctl.signal);
        let answers = [first];
        if (table) {
          const last = Math.max(1, Math.ceil(first.total / first.limit));
          if (page > last) {
            // The filter narrowed while on a later page: show the last one.
            page = last;
            first = await fetchPage(name, latest.current, page, size, ctl.signal);
            answers = [first];
          }
        } else if (count > 1) {
          const rest = await Promise.all(
            Array.from({ length: count - 1 }, (_, i) => fetchPage(name, latest.current, i + 2, size, ctl.signal)),
          );
          answers = [first, ...rest];
        }
        if (ctl.signal.aborted) return;
        setState({ key, items: answers.flatMap((a) => a.items), total: first.total, limit: first.limit, page, loading: false, error: null });
      } catch (e) {
        if (ctl.signal.aborted) return;
        setState((s) => ({ ...s, key, loading: false, error: asError(e) }));
      }
    })();
    return () => ctl.abort();
  }, [name, key, table, wanted, size, version, ready]);

  const loadMore = useCallback(() => {
    if (table || !ready || busy.current || held.current.key !== key) return;
    busy.current = true;
    const next = held.current.pages + 1;
    setState((s) => ({ ...s, loading: true }));
    fetchPage(name, latest.current, next, size)
      .then((a) => {
        if (held.current.key !== key) return;
        held.current = { key, pages: next };
        setState((s) => {
          const have = new Set(s.items.map((r) => r.id));
          return { ...s, items: [...s.items, ...a.items.filter((r) => !have.has(r.id))], total: a.total, loading: false, error: null };
        });
      })
      .catch((e: unknown) => setState((s) => ({ ...s, loading: false, error: asError(e) })))
      .finally(() => {
        busy.current = false;
      });
  }, [name, key, size, table, ready]);

  const fresh = state.key === key;
  const items = (fresh ? state.items : EMPTY) as unknown as T[];
  const total = fresh ? state.total : 0;
  const limit = fresh ? state.limit : size;
  return {
    items,
    total,
    pages: Math.max(1, Math.ceil(total / limit)),
    page: table ? (fresh ? state.page : wanted) : 1,
    hasMore: !table && items.length < total,
    loading: !ready || !fresh || state.loading,
    error: fresh ? state.error : null,
    loadMore,
  };
}

interface Single {
  key: string;
  item?: Row;
  error: Error | null;
}

/** One record by id. A record that is not there is `item: undefined`, not an error. */
export function useRecord<T extends { id: string } = Row>(name: string, id: string | undefined) {
  useSyncExternalStore(subscribe, snapshot);
  const ready = arrived;
  const version = versionOf(name);
  const key = `${name}/${id ?? ""}`;
  const [state, setState] = useState<Single>({ key: "", error: null });

  useEffect(() => {
    if (!ready || id === undefined) return;
    const ctl = new AbortController();
    void (async () => {
      try {
        const res = await getJson(`${name}/${encodeURIComponent(id)}`, ctl.signal);
        if (ctl.signal.aborted) return;
        if (res.status === 404) {
          setState({ key, item: undefined, error: null });
        } else if (res.status >= 200 && res.status < 300) {
          let row = res.body as Row;
          if (longData()) row = stretched({ [name]: [row] })[name][0];
          remember(name, [row]);
          setState({ key, item: row, error: null });
        } else {
          setState((s) => ({ key, item: s.key === key ? s.item : undefined, error: new ApiError(res.status, res.body) }));
        }
      } catch (e) {
        if (ctl.signal.aborted) return;
        setState((s) => ({ key, item: s.key === key ? s.item : undefined, error: asError(e) }));
      }
    })();
    return () => ctl.abort();
  }, [name, id, key, version, ready]);

  const fresh = state.key === key;
  return {
    item: (fresh ? state.item : undefined) as T | undefined,
    loading: id !== undefined && (!ready || !fresh),
    error: fresh ? state.error : null,
  };
}
