/**
 * What this spa's records are, as the pages read them. The fields are the
 * ones src/data/schema.json declares; change both together.
 */
export interface Treatment {
  id: string;
  name: string;
  category: string;
  summary?: string;
  minutes: number;
  price: number;
  /** The longer version, in minutes; 0 or absent where there is none. */
  minutes_long?: number;
  price_long?: number;
  popular?: boolean;
  /** Which of the four pale tints its tile stands on, 1–4. */
  tint?: number;
  status?: string;
  description?: string;
  steps?: string[];
  herbs?: string[];
  good_for?: string[];
  aftercare?: string;
  image?: string;
  image_back?: string;
  image_detail?: string;
}

export interface Category {
  id: string;
  name: string;
  blurb?: string;
}

export interface Therapist {
  id: string;
  name: string;
  role?: string;
  bio?: string;
  joined?: number;
  categories?: string[];
  status?: string;
  days?: string[];
  shift_start?: string;
  shift_end?: string;
  days_off?: string[];
}

export interface Booking {
  id: string;
  reference?: string;
  customer: string;
  email?: string;
  phone?: string;
  note?: string;
  treatment: string;
  minutes: number;
  therapist: string;
  date: string;
  start: string;
  end?: string;
  price?: number;
  status?: string;
  placed_at?: string;
  updated_at?: string;
}

export interface Review {
  id: string;
  name: string;
  treatment?: string;
  rating: number;
  date?: string;
  body: string;
}

export interface Plan {
  id: string;
  name: string;
  tagline?: string;
  visits: number;
  minutes?: number;
  price: number;
  valid_days?: number;
  perks?: string[];
  best_for?: string;
  featured?: boolean;
}

export interface GalleryItem {
  id: string;
  image: string;
  caption?: string;
  kind?: string;
  featured?: boolean;
}

export interface Faq {
  id: string;
  question: string;
  answer: string;
}

export interface Settings {
  id: string;
  open: string;
  close: string;
  slot_step: number;
  buffer_minutes: number;
  lead_minutes: number;
  days_ahead: number;
  cancel_hours: number;
  auto_confirm?: boolean;
}

/** One link of the header, as content.json holds it. */
export interface NavItem {
  label: string;
  href: string;
}

/** Every picture a treatment has, the main one first. */
export function picturesOf(t: Treatment): string[] {
  return [t.image, t.image_back, t.image_detail].filter((s): s is string => Boolean(s));
}

/** The lengths a treatment is offered in, each with its price. */
export function lengthsOf(t: Treatment): { minutes: number; price: number }[] {
  const out = [{ minutes: t.minutes, price: t.price }];
  if (t.minutes_long && t.minutes_long > 0 && t.price_long && t.price_long > 0) {
    out.push({ minutes: t.minutes_long, price: t.price_long });
  }
  return out;
}

/** What a treatment costs at a length; the first length's price when it is not offered. */
export function priceFor(t: Treatment, minutes: number): number {
  return (lengthsOf(t).find((l) => l.minutes === minutes) ?? lengthsOf(t)[0]).price;
}

/** A step written "Title: what happens" as its two halves. */
export function splitStep(step: string): { title: string; body: string } {
  const at = step.indexOf(":");
  return at > 0 ? { title: step.slice(0, at).trim(), body: step.slice(at + 1).trim() } : { title: "", body: step };
}

/** The mean of a set of reviews' stars, to one decimal; 0 for none. */
export function averageRating(reviews: readonly { rating: number }[]): number {
  if (reviews.length === 0) return 0;
  const sum = reviews.reduce((n, r) => n + r.rating, 0);
  return Math.round((sum / reviews.length) * 10) / 10;
}

/** "Nguyễn Lan Anh" → "Lan Anh": the two last words of a Vietnamese name. */
export function shortName(full: string): string {
  const words = full.trim().split(/\s+/);
  return words.length > 2 ? words.slice(-2).join(" ") : full.trim();
}

const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const DAY_NAMES: Record<string, string> = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };

/** A working week as ranges: ["mon","tue","wed","fri"] → "Mon–Wed, Fri". */
export function daysLabel(days: readonly string[] | undefined): string {
  const on = WEEK.map((d) => (days ?? []).includes(d));
  const out: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    if (!on[i]) continue;
    let j = i;
    while (j + 1 < 7 && on[j + 1]) j += 1;
    out.push(j - i >= 2 ? `${DAY_NAMES[WEEK[i]]}–${DAY_NAMES[WEEK[j]]}` : WEEK.slice(i, j + 1).map((d) => DAY_NAMES[d]).join(", "));
    i = j;
  }
  return out.join(", ");
}

/** The letter a person's tile carries: the first letter of their given name. */
export function initialOf(full: string): string {
  const words = full.trim().split(/\s+/);
  return (words[words.length - 1]?.[0] ?? "").toUpperCase();
}
