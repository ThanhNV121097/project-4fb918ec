# Sen Trắng Spa in Apothecary

The owner chose the template **Apothecary** by looking at it: the name set across the whole page, pastel tiles, close photographs of skin, one warm button. There is no direction to find. This file is how a small spa in An Thượng sits inside it.

## What carries what

| Template device | What it holds here | Built by |
|---|---|---|
| Full-width wordmark | **Sen Trắng Spa**, one line across the measure, again at the foot of every page | `SiteHeader`, `SiteFooter`, `FitWord` |
| Overlaid card | Signature Lotus Facial and Aroma Body Massage, each over its own second picture; kind at the left of the hairline, "From" price at the right. The same frame sits over the sign-in photograph and the About photograph, saying what the page is for | `Home` → `Hero`, `AuthPage`, `About` |
| Pastel product tile | A **treatment**: the photograph mounted on a lotus pink, celadon, butter or peach tile, name, one line and price under it | `TreatmentCard` |
| Mosaic | Three gallery pictures of differing widths at one height; the whole gallery page is the same idea in rows | `Home`, `Gallery` |
| Accent button | "Book this treatment", "Confirm booking": the only lotus coral on a screen | `AccentButton` |
| Disclosure list | The featured treatment's steps, herbs and cancelling rule; a treatment's about and aftercare; the questions on the contact page | `Disclosure` |

Section order on the home page follows the template: name → framed photographs → row of cards → story → most booked → mosaic → one treatment in detail → full-width photograph → name again.

## What moved from the template, and why

- **Accent** `#E74421` → `#CF3E36` (lotus coral). Still the one saturated warm colour; darkened a little so white capitals clear 4.5:1, and turned towards the pink of the sen flower.
- **Tints** lilac and pale blue → lotus pink `#F7E4E6` and celadon `#E3EFE7`; butter and peach kept. Four pale tiles, each with one job: tell treatments apart.
- **Secondary ink** `#8A8A8A` → `#636363`, and the **frame fill** over a photograph from the template's faint grey to a warm near-black wash that is a 20% haze through the middle of the frame (it was a flat 56%, which turned the frame into a slab that hid the oil bottle it names) and deepens to about 70% at the top and the foot, where the words sit, so the contrast is made under the letters and the photograph is not veiled: the template's grey read 3.2:1 on its own ground and its frame lost its words on a pale photograph; the ink now clears AA.
- **Soft band** `#F8E3DA` → `#F9E2DD`. Everything else — Inter 500, 72px / 40px, −0.04em, `--radius` 12px, 8px on inputs, the 1500px page, the card elevation — is the template's.

## What the template has that this build cannot make

- **One model, one light, one skin.** The photographs are stock: Pixabay, warm, close, hands and skin where the library has them, and still life (herbs, stones, oil, towels) where it does not. The tint around each photograph carries the colour, so the row holds together when the pictures do not.
- **Designed bottles on tiles.** A spa sells hours, not packs. The "product" on the tile is the treatment in use or what it is made of, mounted on the tint like a print on card.
- **People.** There are six therapists and no photographs of them. Their tiles carry the initial of their given name in the display face; a strangers' face would be a false claim about a named person.

## Booking, which the template has no page for

The template's bag and checkout become a booking: a treatment, a therapist (or "any available"), a day and a start time. The page is a numbered sequence because it is one, and its summary is the template's tile: the treatment on its tint, the figures, and the warm button. Nothing is paid online; the page says so in the same place as the price.

## The gaps in the brief, and where each answer sits

- **How late may a guest cancel** — four hours before the start, from the account. `settings` record `cancel_hours`, edited in `/admin/settings`; read by `lib/booking.ts → canCancel`, shown on `/book`, `/booking/:id`, `/account`, `/policies/cancellation`. *Assumed.*
- **Confirmed at once, or approved by the owner** — at once; `settings.auto_confirm` turns it off and new bookings are then `pending` ("Waiting"). An email confirmation is drawn inside `AfterLaunch` on `/booking/:id`. *Assumed.*
- **One length or two** — each treatment has a base length and, where offered, a longer one with its own price (`minutes`, `price`, `minutes_long`, `price_long`). *Assumed.*
- **Therapists' days, hours and the gap between guests** — each therapist has working days, a shift and dated days off (`/admin/therapists`); the spa keeps a 15-minute gap, starts every 30 minutes, needs two hours' notice and books 30 days ahead (`settings`). *Assumed.*
- **Pricing plans** — a single visit, a set of three and a set of six, compared in one table, and under it every treatment by length and price (`plans`, `/admin/plans`). Sets are bought at the spa; each visit is still booked online. *Assumed.*

## THE PAGES NOBODY DREW

`/treatments`
WHO ARRIVES: somebody who has decided to book something and has not decided what; they scan names, lengths and prices, and narrow by kind of care. THE FIRST SCREEN: the word "Treatments" at 72px with the count at the right end of a hairline, then the kinds as pills and the length and sort controls; the first row of four tiles is in view at 1440×790. THE LOOK: the PASTEL TILE grid (each treatment on its own tint, the book button at the tile's corner) and the soft-tinted band at the foot that holds one question and one link. FROM WHAT YOU LOOKED AT: https://baymard.com/mcommerce-usability/benchmark/mobile-page-types/product-list (the page-kind: a list that says how many, narrows by what its things vary by, keeps its place); https://herbalspa.vn/en/herbal-spa-menu/herbal-spa-menu-56.html (a menu grouped by kind of care, with the length and price of every treatment and no price hidden behind a click); https://traspa.vn/en/ (four kinds of care, each with a "from" price, so the kinds are the first filter).

`/treatments/:id`
WHO ARRIVES: a guest who has picked a treatment and wants to know what happens in it, how long, how much and who gives it. THE FIRST SCREEN: the photographs, large, at the left (about half the width), and at the right the name at 72px, the stars, the price at 36px, the length chips, the warm button and the three lines of terms; all in view at 1440×790. THE LOOK: the ACCENT BUTTON and the DISCLOSURE LIST (about and aftercare), over a PASTEL TILE row of the next treatments; the picture answers the pointer (lens). FROM WHAT YOU LOOKED AT: https://baymard.com/mcommerce-usability/benchmark/mobile-page-types/product-page (the page-kind: gallery, price, choice and action first, longer answers behind tabs, the way on at the foot); https://dribbble.com/search/product-page (composition: the photograph and the name are the two largest things, and the figure is set large); https://traspa.vn/en/ (the treatment as numbered steps in order, and "no deposit, pay at the spa" next to the button); https://herbalspa.vn/en/herbal-spa-menu/herbal-spa-menu-56.html (every length with its own price).

`/book`
WHO ARRIVES: a guest ready to give a time; they have to pick a treatment, a person and a slot that is really free. THE FIRST SCREEN: "Book a treatment" at 72px, then step 01 with the treatments grouped by kind and, at the right, the empty summary tile. THE LOOK: the PASTEL TILE as the summary (the treatment on its tint, the total as the largest figure) and the ACCENT BUTTON as the confirm; the four steps are numbered because they are a sequence. FROM WHAT YOU LOOKED AT: https://baymard.com/checkout-usability/benchmark/step-type/order-review (the page-kind: what is being bought stays in view beside the form, the total says what it is, and what happens after the button is said before it is pressed); https://dribbble.com/search/checkout-page (composition: form left, a summary card right, the one action in the summary); https://traspa.vn/en/ ("pay at the spa after your treatment", no deposit, said beside the action).

`/booking/:id`
WHO ARRIVES: a guest who has just pressed confirm, or comes back to it from the account. THE FIRST SCREEN: "You are booked." at 72px, the day and time at 30px under it, then the four stages as one line with the current one marked. THE LOOK: the PASTEL TILE with the booking's figures, and a hairline list of where, who to ask and what to know; the email line is drawn in `AfterLaunch`. FROM WHAT YOU LOOKED AT: https://baymard.com/checkout-usability/benchmark/step-type/receipt (the page-kind: the answer first and largest, then the steps, then what was ordered with its picture, where it is going and who to ask); https://dribbble.com/search/checkout-page (composition: one big confirmation line above a quiet two-column summary).

`/account`
WHO ARRIVES: a guest who wants to see what is booked, or to cancel. THE FIRST SCREEN: "Welcome back," and the first name at 72px, the email and the way out at the right; under them the bookings still to come, each as a row with the date set large on its tint and its cancel button. THE LOOK: PASTEL date tiles and the ACCENT BUTTON on the empty state, which shows what to do instead of a blank list. FROM WHAT YOU LOOKED AT: https://dribbble.com/search/empty-state (composition: an empty list says what would fill it and carries the one action); https://baymard.com/checkout-usability/benchmark/step-type/receipt (booking rows carry the reference, the price and where to go next).

`/sign-in`
WHO ARRIVES: a guest with an account, often sent here from the booking page with a half-made booking. THE FIRST SCREEN: a full-height photograph at the left with the thin frame saying what an account is for, and at the right "Sign in" at 72px, two fields, the warm button. THE LOOK: the OVERLAID CARD over the photograph and the ACCENT BUTTON. FROM WHAT YOU LOOKED AT: https://dribbble.com/search/login-page (composition: a picture half and a form half, the form short, the other way in one line under it).

`/register`
WHO ARRIVES: a guest without an account, at the end of the booking page or from the sign-in page. THE FIRST SCREEN: the same photograph and frame, "Create your account" at 72px, name, email, phone, password. THE LOOK: the same two devices, the OVERLAID CARD and the ACCENT BUTTON, with three lines of why an account is worth having under the form. FROM WHAT YOU LOOKED AT: https://dribbble.com/search/login-page (the same half-and-half, and a short list of what the account gives).

`/pricing`
WHO ARRIVES: somebody weighing a single visit against a set, or checking what a treatment costs at 60 or 90 minutes. THE FIRST SCREEN: "Plans" at 72px and the table of three plans, each plan's head a tinted tile with its price at 36px and the middle one on the soft band. THE LOOK: PASTEL TILES as column heads and the ACCENT BUTTON under the table. FROM WHAT YOU LOOKED AT: https://traspa.vn/en/ (packages compared by what each adds, with a "compare packages" step); https://herbalspa.vn/en/herbal-spa-menu/herbal-spa-menu-56.html (a price per length in a column, so a guest reads across); https://baymard.com/mcommerce-usability/benchmark/mobile-page-types/product-list (comparison figures aligned in columns).

`/schedule`
WHO ARRIVES: a guest who wants to know who is in on Saturday and when they are free. THE FIRST SCREEN: "This week" at 72px, the seven days as a strip, and the week's grid of six therapists by seven days. THE LOOK: PASTEL TILES carrying each therapist's initial, and a row of start times that are links into the booking. FROM WHAT YOU LOOKED AT: https://traspa.vn/en/ (opening hours stated plainly, every day); https://baymard.com/checkout-usability/benchmark/step-type/order-review (choosing a time is part of the order, so a free time is a link that carries the choice forward).

`/about`
WHO ARRIVES: a guest deciding whether to trust a small place with their skin. THE FIRST SCREEN: "About us" at 72px and a full-width photograph with the thin frame over it. THE LOOK: the OVERLAID CARD, the PASTEL TILE for each of the six therapists, and the ACCENT BUTTON at the foot. FROM WHAT YOU LOOKED AT: https://traspa.vn/en/ (the ingredients explained as part of the story, and the numbers a visitor can check); https://dribbble.com/search/contact-page (composition: one photograph, then short text at a reading measure).

`/gallery`
WHO ARRIVES: somebody who wants to see the work and the rooms before they book. THE FIRST SCREEN: "Gallery" at 72px, the kind pills, then the first row of two pictures, 34rem tall and edge to edge. THE LOOK: the MOSAIC, repeated in rows of different widths and one height. FROM WHAT YOU LOOKED AT: https://dribbble.com/search/product-page (composition: the photograph is the page; captions are small and sit on the picture).

`/contact`
WHO ARRIVES: a guest who would rather ring or message than book, or who has a question. THE FIRST SCREEN: "Contact" at 72px, the phone number at 40px on a lotus tile with the other ways under it, and the map beside it. THE LOOK: the PASTEL TILE for the ways to reach us, and the DISCLOSURE LIST for the questions guests ask. FROM WHAT YOU LOOKED AT: https://dribbble.com/search/contact-page (composition: the ways to reach the business beside the form, the map large); https://traspa.vn/en/ (address, hours and "call, message, or book" side by side).

`/policies/cancellation`, `/policies/privacy`, `/policies/terms`
WHO ARRIVES: a guest checking how late they can cancel, what is kept about them, or on what terms they book. THE FIRST SCREEN: the title at 72px, the date, then the sections as a heading at the left and the words at the right, at 65 characters. THE LOOK: no photograph; the template's type and hairlines carry it. FROM WHAT YOU LOOKED AT: https://traspa.vn/en/ (the plain statement "you pay at the spa after your treatment, no deposit" is the one policy a guest looks for; it opens the cancellation page too).

`/admin/sign-in`
WHO ARRIVES: the owner or an admin. THE FIRST SCREEN: the management area's own sign-in card on its slate ground. THE LOOK: the scaffold's `SignInPage`, which the brief does not restyle. FROM WHAT YOU LOOKED AT: https://dribbble.com/search/login-page (a short form, a word on who it is for).

## COMMITMENTS

- The home page's first screen is **Sen Trắng Spa** set in one line across the whole page measure at 1440px, with a line of small type under each end and a hairline beneath; the name is set across the page again at the foot of every page.
- Under the name two photographs sit side by side, each with a thin white frame drawn over it carrying a treatment's name large at its top and, on a hairline at its foot, the kind of care at the left and "From" and the price at the right; under them a row of small white cards runs off the right edge of the screen.
- A treatment is a rounded tile on **its own** pale tint (lotus pink, celadon, butter or peach) with the photograph mounted on it and the name, one line and price under; four to a row at 1440, two on a phone.
- The home page has a mosaic: three gallery pictures of differing widths (5/12, 3/12, 4/12) at one height with an 8px gap; the gallery page repeats it in rows.
- The button that books is a full-width rectangle in lotus coral `#CF3E36` with white capitals and is the only saturated colour on its screen: "Book this treatment", "Confirm booking", "Book your first visit".
- The booking page is four numbered steps at the left and a sticky tinted summary tile at the right (at 1440 and 1180); a start time that is taken is struck through and cannot be chosen.
- The featured treatment on the home page and every treatment's own page carry a disclosure list: a label and a + on each row with a hairline between.
- Lively motion, all of it ending in the finished page: page titles rise word by word, the two hero photographs drift against the scroll and tilt under the pointer, the figures in the story count up to the number of therapists, treatments and reviews, the cards tilt, and the warm button leans toward the pointer.
