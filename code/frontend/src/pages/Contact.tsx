import { T, useContent } from "../editable";
import { usePageMeta } from "../seo";
import { useCollection } from "../data";
import type { Faq } from "../lib/spa";
import { Picture } from "../picture";
import ContactForm from "../components/ContactForm";
import { digits } from "../components/ContactDock";
import Disclosure from "../components/Disclosure";
import Icon from "../components/Icon";
import MapEmbed from "../components/MapEmbed";
import PageHead from "../components/PageHead";
import SocialIcon from "../components/SocialIcon";

/**
 * HOW TO REACH US: the number set large on a tile of its own, the other ways
 * under it and a photograph of the room beside it, so the first screen is
 * ours and not a third party's map; then the map under its own heading, the
 * form, and the questions guests ask before they book, as a list that opens.
 * Details are drawn only where the owner gave them.
 */
export default function Contact() {
  usePageMeta("pages.contact.title", "pages.contact.description");
  const phone = useContent("contact.phone");
  const zalo = useContent("contact.zalo");
  const email = useContent("contact.email");
  const address = useContent("contact.address");
  const hours = useContent("contact.hours");
  const room = useContent("pages.contact.image");
  const roomAlt = useContent("pages.contact.image_alt");
  const faqs = useCollection<Faq>("faqs", { pageSize: 20 }).items;
  const row = "flex items-start gap-3 border-t border-[var(--line)] py-4 text-sm text-ink hover:text-accent";
  return (
    <div className="pb-8">
      <PageHead k="pages.contact.heading" aside={<T k="pages.contact.aside" />} />

      <section className="mt-8 grid gap-10 lg:grid-cols-[26rem_1fr] lg:gap-16">
        <div className="flex flex-col rounded bg-[var(--tint-1)] p-6">
          <T k="pages.contact.call" as="p" className="text-xs uppercase tracking-wider text-ink-soft" />
          {digits(phone) && (
            <a href={`tel:${digits(phone)}`} data-testid="contact-phone" className="mt-3 inline-flex items-center gap-3 text-[length:var(--size-h2)] font-medium leading-none tabular-nums tracking-tight text-ink hover:text-accent">
              <Icon name="phone" size={26} />{phone}
            </a>
          )}
          <div className="mt-8">
            {digits(zalo) && <a href={`https://zalo.me/${digits(zalo)}`} target="_blank" rel="noreferrer" data-testid="contact-zalo" className={row}><SocialIcon network="zalo" size={18} /><span><T k="pages.contact.zalo" /> <span className="tabular-nums">{zalo}</span></span></a>}
            {email && <a href={`mailto:${email}`} data-testid="contact-email" className={row}><Icon name="mail" size={18} />{email}</a>}
            {address && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`} target="_blank" rel="noreferrer" className={row}><Icon name="address" size={18} />{address}</a>}
            {hours && <p className={row.replace("hover:text-accent", "")}><Icon name="hours" size={18} /><span><T k="pages.contact.hours" /> {hours}</span></p>}
          </div>
        </div>
        {room && (
          <div className="relative h-72 overflow-hidden rounded lg:h-auto lg:min-h-[26rem]">
            <Picture src={room} alt={roomAlt} width={1280} height={855} loading="eager" sizes="(min-width: 1024px) 60vw, 100vw" className="absolute inset-0 h-full w-full object-cover" />
          </div>
        )}
      </section>

      {address && (
        <section className="mt-16 grid gap-8 lg:mt-24 lg:grid-cols-[26rem_1fr] lg:gap-16">
          <div>
            <T k="pages.contact.find_title" as="h2" className="max-w-[12ch] text-[length:var(--size-h2)] leading-[1.04] text-ink" />
            <T k="pages.contact.find_line" as="p" className="mt-4 max-w-[34ch] text-sm leading-relaxed text-ink-soft" />
          </div>
          <div className="min-w-0">
            <MapEmbed className="h-80 lg:h-[24rem]" />
            <a href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`} target="_blank" rel="noreferrer" data-testid="contact-directions"
              className="mt-4 inline-flex items-center gap-2 text-sm text-ink underline underline-offset-4 hover:text-accent">
              <Icon name="directions" size={16} /><T k="pages.contact.directions" />
            </a>
          </div>
        </section>
      )}

      <section className="mt-16 grid gap-8 lg:mt-24 lg:grid-cols-[26rem_1fr] lg:gap-16">
        <div>
          <T k="pages.contact.form_title" as="h2" className="max-w-[12ch] text-[length:var(--size-h2)] leading-[1.04] text-ink" />
          <T k="pages.contact.form_line" as="p" className="mt-4 max-w-[34ch] text-sm leading-relaxed text-ink-soft" />
        </div>
        <ContactForm className="min-w-0 max-w-[40rem]" fields={[{ key: "treatment" }]} />
      </section>

      {faqs.length > 0 && (
        <section className="mt-16 grid gap-8 lg:mt-24 lg:grid-cols-[26rem_1fr] lg:gap-16">
          <T k="pages.contact.faq_title" as="h2" className="max-w-[12ch] text-[length:var(--size-h2)] leading-[1.04] text-ink" />
          <Disclosure className="max-w-[44rem]" rows={faqs.map((f) => ({ label: f.question, content: f.answer }))} />
        </section>
      )}
    </div>
  );
}
