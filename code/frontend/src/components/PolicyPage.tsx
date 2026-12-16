import { Link } from "react-router-dom";
import { content, T, useContent, useList } from "../editable";
import { usePageMeta } from "../seo";
import { digits } from "./ContactDock";
import Icon from "./Icon";

/**
 * A policy page — returns and refunds, delivery, privacy, terms — read from
 * content.json's `policies.<name>`:
 *
 *   "policies": { "returns": { "title": "Returns and refunds",
 *     "description": "One sentence for search results.",
 *     "updated": "Last updated 1 December 2026",
 *     "sections": [{ "heading": "Changed your mind?", "body": "…" }] } }
 *
 * A shop that takes orders has all four, one route each, linked from the
 * footer, because a buyer who cannot find how to send a thing back does not
 * send money first. Words the owner never gave are invented and their path is
 * in content.json's "_invented", so Approve asks the owner about each.
 * Every heading and paragraph is editable in the Studio. Style it to the
 * design; keep its shape — one heading, the date, the sections in order.
 *
 * A POLICY PAGE IS WORDS, AND CARRIES NO PICTURE. No band, no hero, no
 * photograph beside the title: there is nothing to show about a returns
 * policy, and four pages that share one layout share its picture — run
 * a1fd7e47 put one band photograph on all four and the walk reported it as
 * one picture for four records (image-duplicate). The look is carried by its
 * type, its rules and its colours. open_pr's policy-pages gate refuses a
 * picture here or in a page that draws this.
 */
export default function PolicyPage({ name, className = "" }: { name: string; className?: string }) {
  const base = `policies.${name}`;
  usePageMeta(`${base}.title`, `${base}.description`);
  const sections = useList<{ heading?: string; body?: string }>(`${base}.sections`);
  const updated = useContent<string | undefined>(`${base}.updated`);
  const phone = useContent<string>("contact.phone");
  const also = useContent<string>("policies.also");
  const store = content() as { policies?: Record<string, unknown> };
  const others = Object.keys(store.policies ?? {}).filter((n) => n !== name && typeof store.policies?.[n] === "object");
  return (
    <article className={`grid w-full gap-10 py-12 md:py-20 lg:grid-cols-[1fr_minmax(0,46rem)] lg:gap-16 ${className}`} data-policy={name}>
      <header className="lg:sticky lg:top-8 lg:flex lg:min-h-[calc(100svh-var(--header-h)-8rem)] lg:flex-col lg:self-start">
        <T k={`${base}.title`} as="h1" className="max-w-[12ch] text-[length:var(--size-h1)] leading-[1.02] text-ink" />
        {updated && <T k={`${base}.updated`} as="p" className="mt-6 text-sm text-ink-soft" />}
        {digits(phone) && (
          <div className="mt-10 hidden max-w-[22rem] rounded bg-[var(--tint-1)] p-5 lg:block">
            <T k="policies.help" as="p" className="text-sm leading-snug text-ink" />
            <a href={`tel:${digits(phone)}`} className="mt-3 inline-flex items-center gap-2 text-xl font-medium tabular-nums text-ink hover:text-accent"><Icon name="phone" size={20} />{phone}</a>
          </div>
        )}
        {others.length > 0 && (
          <nav aria-label={also} className="mt-10 hidden max-w-[22rem] rounded bg-[var(--tint-2)] p-5 lg:mt-auto lg:block">
            <T k="policies.also" as="p" className="text-xs uppercase tracking-wider text-ink-soft" />
            <ul className="mt-3 flex flex-col gap-2.5">
              {others.map((n) => (
                <li key={n}>
                  <Link to={`/policies/${n}`} className="inline-flex items-center gap-2 text-lg leading-tight text-ink underline-offset-4 hover:underline">
                    <Icon name="next" size={16} /><T k={`policies.${n}.title`} />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </header>
      <div className="border-t border-line">
        {sections.map((s, i) => (
          <section key={i} className="grid gap-3 border-b border-line py-7 md:grid-cols-[12rem_1fr] md:gap-8">
            {s.heading && <T k={`${base}.sections.${i}.heading`} as="h2" className="text-lg leading-tight text-ink" />}
            {s.body && <T k={`${base}.sections.${i}.body`} as="p" className="whitespace-pre-line text-[15px] leading-relaxed text-ink" />}
          </section>
        ))}
      </div>
    </article>
  );
}

/**
 * The business's registered name and registration number, for the footer:
 * "Cỏ May Flowers Co., Ltd · Business registration no. 0318 456 789". From
 * content.json's `legal` ({ name, registration, registration_label }); nothing
 * shows while both are empty. A number the owner never gave is invented and
 * marked in "_invented", like every other claim about the business.
 */
export function LegalLine({ className = "" }: { className?: string }) {
  const name = useContent<string | undefined>("legal.name");
  const number = useContent<string | undefined>("legal.registration");
  const label = useContent<string | undefined>("legal.registration_label");
  if (!name && !number) return null;
  return (
    <p className={`text-xs leading-relaxed text-ink-soft ${className}`} data-legal>
      {name && <T k="legal.name" />}
      {name && number && " · "}
      {number && (
        <>
          {label ? <T k="legal.registration_label" /> : "Business registration no."} <T k="legal.registration" />
        </>
      )}
    </p>
  );
}
