/**
 * NOTHING MOVES WHEN THE RECORDS LAND.
 *
 * On the published site the records come from the API after the page is
 * drawn. Whatever the page drew in the meantime — a hero, the heading of a
 * band whose cards have not come, the band after it — is pushed down when
 * they arrive, under the visitor's thumb. Measured with the records a second
 * late (the walk's slow-data mode): every one of the nine built looks moved,
 * home pages by 0.2–0.7 of a layout-shift score where 0.1 is "good", because
 * a band of records is drawn only once there are records in it.
 *
 * So on the FIRST load the page's own content (<main>) waits, hidden, until
 * the records it asked for have arrived — at most FIRST_DATA_MAX_MS — and
 * then appears whole; the header and the footer are drawn at once. Content
 * that appears is not a shift; content that moves is. After the first load
 * this does nothing: a later page is reached by a click, and a shift within
 * half a second of a click is the visitor's own.
 *
 * Every request a hook makes goes through track(); src/data/index.ts does it,
 * and so must the version of that file the data story writes.
 */
export const FIRST_DATA_MAX_MS = 1500;

let pending = 0;
let holding = false;
let timer = 0;

function root(): HTMLElement | null {
  return typeof document === "undefined" ? null : document.documentElement;
}

function lift() {
  holding = false;
  window.clearTimeout(timer);
  root()?.removeAttribute("data-loading");
}

// Lifted a moment after the last request ends, so the page has drawn what
// that request brought before it is shown.
function settle() {
  if (!holding) return;
  window.setTimeout(() => {
    if (holding && pending === 0) lift();
  }, 30);
}

/** Hide the page's content until its records are in. Called when this
 *  module is first imported — before any hook can start a request, since
 *  src/data/index.ts imports it — and not in the Studio's canvas, which draws
 *  the page still, or under a test runner. */
export function holdUntilData() {
  const el = root();
  if (!el || holding || import.meta.env.MODE === "test") return;
  if (new URLSearchParams(window.location.search).has("canvas")) return;
  holding = true;
  el.setAttribute("data-loading", "");
  timer = window.setTimeout(lift, FIRST_DATA_MAX_MS);
}

holdUntilData();

/** After the first render (main.tsx): a page that asked for nothing is shown.
 *  Asked after the first frame, by when React has committed the page and run
 *  the effects that start its requests — checked straight after render(), a
 *  page whose effects had not run yet was shown empty on a slow phone. */
export function firstRendered() {
  if (typeof window === "undefined" || !holding) return;
  window.requestAnimationFrame(() => window.setTimeout(settle, 0));
  // A browser that is not painting this tab never runs the frame above, and
  // the page would stay hidden for the whole FIRST_DATA_MAX_MS: a blank
  // first screen. The effects that start requests have run well before this.
  window.setTimeout(settle, 250);
}

/** Wraps a request a data hook makes. While the first load is held, the page
 *  stays hidden until every such request has ended, answered or not. */
export function track<T>(request: Promise<T>): Promise<T> {
  if (!holding) return request;
  pending += 1;
  const done = () => {
    pending -= 1;
    if (pending === 0) settle();
  };
  request.then(done, done);
  return request;
}

/** True while the first load is held (for tests). */
export function held(): boolean {
  return holding;
}
