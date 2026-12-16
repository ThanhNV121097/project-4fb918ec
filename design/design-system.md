# Design System — Sen Trắng Spa

> Source of truth: the approved design in `code/frontend/src` (tokens in `src/theme.css`, words in `src/content.json`, Tailwind names in `src/index.css`).
> Every value below is extracted from it. Colours are named by token; the value lives in `src/theme.css`, and a hex written here is what it reads today — the owner may re-tint the four palette colours and change any word in the Studio.

Last updated: 2026-12-16

Direction: template "Apothecary", built — a pale grey page, white cards, near-black type set tight, four pastel tints that a treatment's tile stands on, and ONE warm accent (lotus coral) used once a screen. One mode only (`color-scheme: light`); there is no dark mode. Motion level: lively.

## 1. Foundations

### 1.1 Color

Public site tokens (`:root` in `theme.css`; Tailwind utility in brackets).

| Token | Value today | Used for |
|---|---|---|
| `--ground` [`bg-ground`] | `#F7F7F7` | Page background; form-field fill |
| `--surface` [`bg-surface`] | `#FFFFFF` | Cards, review cards, pills on tiles, icon buttons |
| `--ink` [`text-ink`] | `#181818` | Body and heading text; selected-slot fill |
| `--ink-soft` [`text-ink-soft`] | `#636363` | Captions, secondary text, field labels |
| `--accent` [`bg-accent`, `text-accent`] | `#CF3E36` | The one warm colour: the booking button, the call dock button, "View all" links |
| `--accent-ink` [`text-accent-ink`] | `#FFFFFF` | Text on accent |
| `--accent-soft` | `#F9E2DD` | Soft accent wash (defined) |
| `--danger` [`bg-danger`] | `#B42318` | Only what is about to be lost or a failed field |
| `--danger-ink` | `#FFFFFF` | Text on danger |
| `--wash` [`bg-wash`] | `color-mix(ink 6%, surface)` | Selected or hovered row/menu item; derived, follows the palette |
| `--line` [`border-line`] | `rgba(24,24,24,.10)` | Section hairlines and dividers — nearly invisible by intent |
| `--field-line` [`border-field`] | `rgba(24,24,24,.42)` | The edge of an input |
| `--tint-1` … `--tint-4` | `#F7E4E6` lotus pink, `#E3EFE7` celadon, `#FEEFD0` butter, `#F5E7DE` peach clay | The tile a treatment, therapist or similar record stands on; a record keeps its tint everywhere (`tintOf`) |
| `--band` | `#F0F0F0` | Quiet band behind the hero's photographs |
| `--product-ground` | `#F0F0F0` | Tile behind a picture until it loads |
| `--product-ground-ink` | `#8A8A8A` | Caption on that tile |
| `--picture-ground` / `--picture-ink` | `var(--surface)` / `var(--ink-soft)` | A picture block where the photograph is missing |
| `--on-photo` | `#FFFFFF` | Type laid on a photograph |
| `--photo-deep` | `#B9AFA6` | Deep tone of a photograph placeholder |
| `--frame`, `--frame-fill`, `--frame-solid`, `--frame-wash`, `--frame-shadow` | white 72% line; dark brown haze fills and a top-to-foot gradient; dark shadow | The frame drawn over a hero photograph, darker at top and foot where words sit |

The owner's four editable palette colours are `--accent`, `--accent-ink`, `--ground`, `--ink` (with `--surface` and `--ink-soft` as the page's own pair); each keeps its role.

Management area (`[data-dashboard]` scope, fixed, not the owner's brand and not a second mode): `--ground #F8FAFC`, `--surface #FFFFFF`, `--ink #0F172A`, `--ink-soft #64748B`, `--accent #2563EB`, `--line #E2E8F0`, `--field-line #CBD5E1`, `--danger #DC2626`, `--wash #F1F5F9`, picture ground `#F1F5F9`. Radius 6/4px; denser. Typeface is NOT overridden.

#### Contrast audit

| Foreground | Background | Ratio | Passes |
|---|---|---|---|
| `--ink` | `--ground` | 16.6:1 | AA |
| `--ink` | `--surface` | 17.8:1 | AA |
| `--ink-soft` | `--ground` | 5.6:1 | AA |
| `--ink-soft` | `--surface` | 6.0:1 | AA |
| `--ink-soft` | `--tint-1` (lowest of the four tints) | 4.9:1 | AA |
| `--ink` | `--tint-1`…`--tint-4` | ≥ 14:1 | AA |
| `--accent-ink` | `--accent` | 4.8:1 | AA (small capitals at 12px — see deviations) |
| `--accent` (text) | `--ground` | 4.5:1 (4.46 measured) | Borderline, see deviations |
| `--ground` | `--ink` (selected slot) | 16.6:1 | AA |
| `--danger-ink` | `--danger` | 6.6:1 | AA |
| `--accent-ink` | dashboard `--accent` | 5.2:1 | AA |
| `--product-ground-ink` | `--product-ground` | 3.0:1 | FAIL for small text, see deviations |
| `--field-line` (blended) | `--ground` | 2.7:1 | FAIL for 3:1 UI border, see deviations |

### 1.2 Spacing

Base unit 4px. Tailwind's spacing scale is this scale (`p-4` = `--space-4`).

| Token | Value |
|---|---|
| `--space-1` | `4px` |
| `--space-2` | `8px` |
| `--space-3` | `12px` |
| `--space-4` | `16px` |
| `--space-6` | `24px` |
| `--space-8` | `32px` |
| `--space-12` | `48px` |
| `--space-16` | `64px` |

Layout values: `--page` 1500px (max page width, `max-w-page`), `--gutter` `clamp(16px, 2.8vw, 42px)`, `--header-h` 64px, `--dock-space` `calc(88px + safe-area inset)` kept clear at the foot below 1024px.

### 1.3 Typography

- Body: `Inter` (`--font-body`), fallback `sans-serif`; 17px / 1.6, antialiased.
- Headings: `Inter` (`--font-display`), fallback `system-ui, sans-serif`.
- Mono: not used.

| Token | Size | Line height | Weight | Used for |
|---|---|---|---|---|
| `--size-h1` | `clamp(2.5rem, 5vw, 4.5rem)` (40–72px) | 1.04 | 500 | Page h1 |
| `--size-h2` | `clamp(1.75rem, 2.8vw, 2.5rem)` (28–40px) | 1.04–tight | 500 | Section heads (`SectionHead`) |
| h3 | Tailwind `text-lg` (18px) in cards | tight | 500 | Therapist name, card titles |
| Body | 17px | 1.6 | 400 | Running text |
| Small | `text-sm` 14px | — | 400/500 | Nav, labels, disclosure rows, review text |
| Card text | `0.9375rem` / `0.8125rem` (15 / 13px) | snug | 400/500 | Treatment name+price / summary and meta |
| Caption | `text-xs` 12px, `11px` for pills | — | 400/500 | Captions, tags, accent button capitals |

Heading levels are used in order. h1–h3 are tied to the face by `index.css`.

| Token | Value | Used for |
|---|---|---|
| `--weight-display` | 500 | h1–h3 (set by token because the CSS reset would otherwise make headings inherit body weight) |
| Body weight | 400 | Running text |
| Medium | `font-medium` 500 | Labels, names, links |
| `--tracking-display` | `-0.04em` | h1–h3 — set very tight |
| Button capitals tracking | `0.14em` | `AccentButton` uppercase label |
| `tabular-nums` | — | Prices, times, dates, durations |

### 1.4 Radius, border, shadow, motion

| Token | Value | Used for |
|---|---|---|
| `--radius` (`rounded`) | 12px | Cards, tiles, inputs, buttons in forms |
| `--radius-sm` | 8px | Accent button, slot cells, photographs on a tile, small icon buttons |
| `--radius-pill` / `rounded-full` | 999px | Round dock buttons, account button, tags on therapist tile, "Coming soon" label |
| Border | 1px, colour `--line` by default | Hairlines; inputs use `--field-line` |
| `--shadow-sm` | `0 1px 2px rgba(27,25,23,.06)` | Resting surface |
| `--shadow-md` | `0 8px 30px -18px rgba(24,24,24,.35)` | Floating surface |
| Dock shadow | Tailwind `shadow-lg` | The two floating contact buttons only |
| `--duration-fast` | 120ms | Hover, focus |
| `--duration-base` | 220ms | Panel open/close |
| `--ease-out` | `cubic-bezier(0.2, 0.7, 0.2, 1)` | Transitions |
| Picture hover | 0.6s same curve; second picture fades 0.35s | Treatment tile image scales 1.05 (motion lively and above) |

Motion level is set by the owner (`html[data-motion]`); "still" and "calm" get none of the picture movement. State changes remain; movement is removed when reduced motion is asked for.

### 1.5 Layout and breakpoints

Tailwind default breakpoints; the design makes real use of `sm` and `lg`.

| Name | Min width | What changes |
|---|---|---|
| `sm` | 640px | Header "Book" link appears; treatment name and price sit on one row; time grid 4 columns |
| `lg` | 1024px | Header shows the nav links, menu toggle and contact dock disappear; time grid 6 columns |

Content sits in `max-w-page` with `--gutter` side padding; `<main>` is at least one screen tall (`100svh`). Below 1024px `<body>` is padded by `--dock-space`.

Z-index scale (only these values are drawn by the design itself):

| Layer | Value |
|---|---|
| Base | `0` |
| Contact dock | `50` |

## 2. Components

Only components the approved design draws are listed. The management area is built from the shadcn/ui kit (`src/components/ui`, `src/components/admin`) inside `DashboardLayout`, scoped by `[data-dashboard]`; it uses the tokens above and takes its look from that scope.

### 2.1 AccentButton

**Purpose** — the one thing that books; once a screen. Not for secondary actions.

**Anatomy** — `[label]` (a link when given `to`, otherwise a button).

| Variant | Tokens | When to use |
|---|---|---|
| Full-width rectangle | `bg-accent`, `text-accent-ink`, `--radius-sm` | The booking action |

**Size** — padding 24px × 16px, 12px (`text-xs`) uppercase capitals, medium weight, tracking 0.14em.

| State | Visual change | Tokens |
|---|---|---|
| Default | Accent fill, white capitals | `--accent`, `--accent-ink` |
| Hover | Opacity 0.9 | — |
| Disabled | Opacity 0.5, not-allowed cursor | — |

**Accessibility** — a real link or button; the label is the accessible name. The design sets no focus ring (see deviations).

### 2.2 SiteHeader (with MenuToggle and MobileMenu)

**Purpose** — thin top row on every guest page; on the home page it carries the name across the whole page.

**Anatomy** — `[menu toggle (below lg)] [nav links (lg+)] [logo (not home)] [Book link (sm+)] [account button]`, then on home `[name set across the page] [two small lines]`, then a hairline. Nav words are `nav.links.N.label`, `header.book`, `header.sign_in` / `header.account`, `header.left`, `header.right`.

| Variant | Tokens | When to use |
|---|---|---|
| Home (wordmark) | name via FitWord, `text-ink-soft` lines | `/` only |
| Thin row | `text-sm`, `--header-h` 64px | Every other page |

| State | Visual change | Tokens |
|---|---|---|
| Default | Ink links | `--ink` |
| Hover | Links underline (4px offset); account button gains a `--surface` fill | `--surface` |
| Menu open (below lg) | Full menu: links at 36px medium, "Book" in accent, then account, phone and Zalo | `--accent`, `--line` |

**Accessibility** — `nav` labelled "Main"; account button has `aria-label` and title; touch target 40×40px.

### 2.3 ContactDock

**Purpose** — call and Zalo within reach on a phone. Hidden at lg and above; each button shows only when its number is in content (`contact.phone`, `contact.zalo`).

**Anatomy** — two 56px round buttons fixed to the lower right, 16px from the edge: Zalo (`--surface`, ring `--line`) and call (`--accent`).

| State | Visual change | Tokens |
|---|---|---|
| Default | Floating, `shadow-lg`, z-index 50 | `--accent`, `--surface` |

**Accessibility** — `aria-label` from `contact.dock.call` / `contact.dock.zalo`; 56px targets; the gap between them lets taps through.

### 2.4 TreatmentCard

**Purpose** — a treatment in a list: on the home page, the catalogue and related rows. Four to a row.

**Anatomy** — `[tinted tile (12px radius, 10px padding)] [photograph 4:5] [name … price] [one-line summary] [clock + minutes "60 / 90" + kind] [small calendar book button, top right]`. "from" (`card.from`) precedes the price when there is more than one length.

| State | Visual change | Tokens |
|---|---|---|
| Default | Tint tile (`--tint-1…4`), ink name, soft summary | `--ink`, `--ink-soft` |
| Hover | Name underlines; photograph scales 1.05 and a second picture fades in (lively motion); book button fills accent | `--accent`, `--accent-ink` |

**Accessibility** — the card is one link; the calendar button has `aria-label` "`card.book` + name"; the button is 32px (below the 44px target — see deviations).

### 2.5 TherapistCard

**Purpose** — one therapist on a tile of their own tint. No photograph exists: the tile shows the initial of the given name at 144px in the display face.

**Anatomy** — `[tile with initial and "since" year] [name h3] [role] [bio, 4 lines max] [category pills] [days · shift] [Book with … link]`.

| State | Visual change | Tokens |
|---|---|---|
| Default | Tint tile, white pills | `--surface`, `--ink` |
| Hover (book link) | Link turns accent | `--accent` |

### 2.6 SlotPicker (DayPicker and TimePicker)

**Purpose** — choose a day (seven columns, first 14 days, the rest behind `book.more_days`) and a start time (3/4/6 columns by breakpoint) in 9:00–21:00 slots. A day or time with nothing free is shown and cannot be chosen.

| State | Visual change | Tokens |
|---|---|---|
| Default (free) | White cell, hairline border | `--surface`, `--line` |
| Hover | Border becomes ink | `--ink` |
| Selected | Ink fill, ground-coloured text | `--ink`, `--ground` |
| Disabled (taken) | Soft text, line-through, opacity 55% | `--ink-soft` |

**Accessibility** — `radiogroup` labelled "Day" / "Start time"; each cell `role="radio"` with `aria-checked`.

### 2.7 ContactForm

**Purpose** — the message form: name, phone or email, message, plus optional booking fields. What is sent reaches the owner in Agent Team. Words are `contact.form.*`.

| State | Visual change | Tokens |
|---|---|---|
| Idle | Fields on `--ground`, 12px radius, `--field-line` border; accent submit | `--field-line`, `--accent` |
| Sending | Submit disabled (opacity 60%), label `contact.form.sending` | — |
| Sent | Form replaced by `contact.form.sent`, 18px text | `--ink` |
| Failed | Error line with `role="alert"` above the button | `--ink` |
| Offline | When sending is not configured, `contact.form.offline` in soft ink | `--ink-soft` |

A hidden "website" field is a spam trap; it is never visible.

### 2.8 Disclosure

**Purpose** — rows with a label and a +; what a buyer asks next sits behind them. A row without content is not drawn.

| State | Visual change | Tokens |
|---|---|---|
| Closed | Label left, + right, hairline under | `--line`, `--ink-soft` |
| Open | + rotates 45° into ×; body text in soft ink | `--ink-soft` |

**Accessibility** — native `details` / `summary`.

### 2.9 ReviewCard

**Purpose** — one guest's words. Anatomy: `[stars] [quote, 5 lines max] [name · date · treatment]` on a white 12px-radius card with a hairline above the caption.

| State | Visual change | Tokens |
|---|---|---|
| Default | White card | `--surface`, `--ink`, `--ink-soft` |

### 2.10 SectionHead

**Purpose** — the head of every row: h2 at left, a small "View all ›" in accent at right, no rule.

| State | Visual change | Tokens |
|---|---|---|
| Default | h2 at `--size-h2`; link accent, medium 14px | `--accent` |
| Hover (link) | Underline | — |

### 2.11 AfterLaunch

**Purpose** — draws a feature that is connected after launch (for example paying by card): shown dimmed, unusable, labelled `site.soon` ("Coming soon").

| State | Visual change | Tokens |
|---|---|---|
| Default | Content at 55% opacity, greyscale, inert; a pill label at top right | `--ink`, `--ground` |

## 3. Content and formatting

- Voice: warm, short, plain; every word comes from `content.json` by key and the owner edits it in the Studio.
- Prices in VND, times in 24-hour form (9:00–21:00), durations in minutes; dates through `formatDate` / `formatPrice` in `src/lib/format`. Numbers use tabular figures.
- Page and section headings are sentence case; the accent button is set in uppercase capitals by style, not by the words.
- Empty or failed states state what is missing and what to do next; wording comes from content keys, not from components.
- Contact details are exactly the owner's: phone and Zalo 0905 123 456, hello@sentrangspa.vn, 25 An Thượng 2, Ngũ Hành Sơn, Đà Nẵng, 9:00–21:00 every day. No bank or wallet number is shown anywhere.

## 4. Known deviations

Checked against `references/ai-defaults.md`: no purple/indigo, no decorative gradient (the only gradient is the scrim over hero photographs, which carries contrast), radius scale of 8/12/pill by element, light shadows, no emoji icons.

| Where | Deviation | Why it stands | Follow-up |
|---|---|---|---|
| `--field-line` on `--ground` | About 2.7:1, below the 3:1 the theme comment asks for | Approved as drawn | Darken `--field-line` (for example to 0.55 alpha) |
| `text-accent` links ("View all", mobile "Book") on `--ground` | 4.46:1 for 14px medium text, just under 4.5:1 | Approved as drawn | Darken `--accent` slightly or underline the link |
| AccentButton, TreatmentCard book button, ContactForm submit, slot cells | No visible focus style of their own; rely on the browser default | Approved as drawn | Add a focus ring in a token before launch |
| TreatmentCard calendar button | 32px, under 44px | Approved as drawn | Enlarge on touch |
| `--product-ground-ink` on `--product-ground` | 3.0:1 for a caption | Only appears while a picture is missing | Darken the token |
| Hover-only effects | The second picture and the 1.05 zoom show on hover only | Decoration; the information is also in the card | None |
| TherapistCard | Initial in place of a photograph | No photographs exist yet | Replace when supplied |
| ContactForm | The tests and the ContactForm file say the failure line uses ink, not `--danger` | Approved as drawn | Consider `--danger` |
| Dashboard scope | Uses blue `#2563EB`, a palette that is not the brand | Deliberate: the management area is a tool with one fixed look | None |

## 5. Change log

| Date | Change | Design PR |
|---|---|---|
| 2026-12-16 | First version, written from the design as submitted for approval | #1 |
