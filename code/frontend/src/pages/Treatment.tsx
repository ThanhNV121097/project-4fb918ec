import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { T, useContent } from "../editable";
import { useRecordMeta } from "../seo";
import { useCollection, useRecord } from "../data";
import { formatPrice } from "../lib/format";
import { qualified } from "../lib/booking";
import { averageRating, lengthsOf, picturesOf, shortName, splitStep, type Category, type Review, type Settings, type Therapist, type Treatment as Item } from "../lib/spa";
import AccentButton from "../components/AccentButton";
import Disclosure from "../components/Disclosure";
import Icon from "../components/Icon";
import ProductGallery from "../components/ProductGallery";
import Rating from "../components/Rating";
import RelatedRow from "../components/RelatedRow";
import ReviewCard from "../components/ReviewCard";
import SpecList from "../components/SpecList";
import TreatmentCard, { tintOf } from "../components/TreatmentCard";
import VariantPicker from "../components/VariantPicker";

/**
 * ONE TREATMENT, and what somebody deciding about it asks: its pictures at the
 * left, large; at the right the name, the stars its guests gave it, the length
 * and what each length costs, and the one warm button — all on the first
 * screen. Then what it is, set out to be compared; the steps; what guests
 * said; and the next treatments along.
 */
export default function Treatment() {
  const { id } = useParams();
  const { item } = useRecord<Item>("treatments", id);
  useRecordMeta(item);
  const kinds = useCollection<Category>("categories", { pageSize: 12 }).items;
  const team = useCollection<Therapist>("therapists", { pageSize: 20 }).items;
  const reviews = useCollection<Review>("reviews", { where: { treatment: id }, pageSize: 20 }).items;
  const settings = useCollection<Settings>("settings", { pageSize: 1 }).items[0];
  const hours = useContent("contact.hours");
  const minWord = useContent("pages.treatment.min");
  const [chosen, setChosen] = useState(0);
  if (!item) {
    return (
      <div className="flex flex-col items-start gap-6 py-24">
        <T k="pages.treatment.missing" as="h1" className="text-[length:var(--size-h1)] text-ink" />
        <AccentButton to="/treatments" className="w-auto"><T k="pages.treatment.back" /></AccentButton>
      </div>
    );
  }
  const kind = kinds.find((k) => k.id === item.category);
  const lengths = lengthsOf(item);
  const minutes = chosen || item.minutes;
  const price = (lengths.find((l) => l.minutes === minutes) ?? lengths[0]).price;
  const who = qualified(item, team);
  const stars = averageRating(reviews);
  return (
    <div className="py-8">
      <nav aria-label="Breadcrumb" className="mb-6 flex items-center gap-1.5 text-sm text-ink-soft">
        <Link to="/treatments" className="hover:text-ink"><T k="pages.treatment.crumb" /></Link>
        {kind && (<><Icon name="next" size={14} /><Link to={`/treatments?category=${kind.id}`} className="hover:text-ink">{kind.name}</Link></>)}
      </nav>

      <section className="grid gap-10 lg:grid-cols-[5fr_6fr] lg:gap-16">
        <ProductGallery images={picturesOf(item)} alt={item.name} aspect="4/5" />
        <div data-record={`treatments:${item.id}`} className="flex min-w-0 flex-col gap-6">
          <div>
            <h1 data-testid="product-name" className="min-w-0 break-words text-[length:var(--size-h1)] leading-[1.02] text-ink">{item.name}</h1>
            <p className="mt-4 max-w-[46ch] text-sm leading-relaxed text-ink-soft">{item.summary}</p>
          </div>
          {reviews.length > 0 && (
            <a href="#guests" className="flex items-center gap-2 text-sm text-ink">
              <Rating value={stars} size={16} />
              <span className="tabular-nums">{stars.toFixed(1)}</span>
              <span className="text-ink-soft underline underline-offset-4">{reviews.length} <T k={reviews.length === 1 ? "pages.treatment.review_one" : "pages.treatment.reviews"} /></span>
            </a>
          )}
          <div className="flex items-end justify-between gap-6 border-y border-line py-5">
            <p data-testid="treatment-price" className="text-4xl font-medium tabular-nums leading-none tracking-tight text-ink">{formatPrice(price)}</p>
            <p className="text-xs text-ink-soft"><T k="pages.treatment.pay_at_spa" /></p>
          </div>
          <VariantPicker label={<T k="pages.treatment.length" />} value={String(minutes)} onChange={(v) => setChosen(Number(v))}
            options={lengths.map((l) => ({ value: String(l.minutes), label: <span className="tabular-nums">{l.minutes} {minWord} · {formatPrice(l.price)}</span> }))} />
          <AccentButton to={`/book?treatment=${item.id}&minutes=${minutes}`} magnetic testid="product-add">
            <Icon name="date" size={16} /><T k="pages.treatment.book" />
          </AccentButton>
          <ul className={`grid gap-4 rounded p-5 text-sm text-ink sm:grid-cols-3 ${tintOf(item.id, item.tint)}`}>
            <li className="flex flex-col items-start gap-2"><Icon name="returns" size={18} className="text-ink-soft" /><span><T k="pages.treatment.cancel_before" /> <span className="tabular-nums">{settings?.cancel_hours ?? 4}</span> <T k="pages.treatment.cancel_hours" /></span></li>
            <li className="flex flex-col items-start gap-2"><Icon name="cash" size={18} className="text-ink-soft" /><T k="pages.treatment.pay" /></li>
            {hours && <li className="flex flex-col items-start gap-2"><Icon name="hours" size={18} className="text-ink-soft" /><span><T k="pages.treatment.open" /> {hours}</span></li>}
          </ul>
        </div>
      </section>

      <section className="mt-16 grid gap-10 lg:mt-24 lg:grid-cols-[5fr_6fr] lg:gap-16">
        <div>
          <T k="pages.treatment.compare" as="h2" className="mb-5 text-[length:var(--size-h2)] leading-[1.04] text-ink" />
          <SpecList items={[
            [<T key="k" k="pages.treatment.spec_kind" />, kind?.name],
            [<T key="l" k="pages.treatment.spec_length" />, <span key="lv" className="tabular-nums">{lengths.map((l) => `${l.minutes} ${minWord}`).join(" or ")}</span>],
            [<T key="d" k="pages.treatment.spec_by" />, who.length > 0 && (
              <span key="dv" className="flex flex-wrap gap-x-3 gap-y-1">
                {who.map((p) => (<Link key={p.id} to={`/book?treatment=${item.id}&minutes=${minutes}&therapist=${p.id}`} className="underline underline-offset-4 hover:text-accent">{shortName(p.name)}</Link>))}
              </span>
            )],
            [<T key="h" k="pages.treatment.spec_herbs" />, (item.herbs ?? []).join(", ")],
            [<T key="g" k="pages.treatment.spec_good" />, (item.good_for ?? []).join(", ")],
          ]} />
        </div>
        <div>
          <T k="pages.treatment.steps" as="h2" className="mb-5 text-[length:var(--size-h2)] leading-[1.04] text-ink" />
          <ol data-testid="treatment-steps" className="border-t border-line">
            {(item.steps ?? []).map((s, i) => {
              const step = splitStep(s);
              return (
                <li key={s} className="grid grid-cols-[2rem_1fr] gap-3 border-b border-line py-4 text-sm">
                  <span className="tabular-nums text-ink-soft">{i + 1}</span>
                  <span className="min-w-0 break-words"><span className="block text-ink">{step.title}</span><span className="mt-0.5 block text-ink-soft">{step.body}</span></span>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      <section className="mt-12 max-w-[44rem]">
        <Disclosure rows={[
          { label: <T k="pages.treatment.about" />, content: item.description },
          { label: <T k="pages.treatment.aftercare" />, content: item.aftercare },
        ]} />
      </section>

      {reviews.length > 0 && (
        <section id="guests" className="mt-16 scroll-mt-8 lg:mt-24">
          <T k="pages.treatment.guests" as="h2" className="mb-6 text-[length:var(--size-h2)] leading-[1.04] text-ink" />
          <div className="grid gap-4 md:grid-cols-2">
            {reviews.map((r) => <ReviewCard key={r.id} review={r} />)}
          </div>
        </section>
      )}

      <RelatedRow<Item> collection="treatments" exclude={item.id} where={{ category: item.category, status: "live" }} max={4} className="mt-16 lg:mt-24"
        title={<T k="pages.treatment.related" as="h2" className="text-[length:var(--size-h2)] leading-[1.04] text-ink" />}>
        {(p) => <TreatmentCard treatment={p} kind={kinds.find((k) => k.id === p.category)?.name} />}
      </RelatedRow>
    </div>
  );
}
