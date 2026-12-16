import { Link } from "react-router-dom";
import { T, useContent, useList } from "../editable";
import { usePageMeta } from "../seo";
import { useCollection, useRecord } from "../data";
import { Picture } from "../picture";
import { formatPrice } from "../lib/format";
import { averageRating, lengthsOf, type Category, type GalleryItem, type Review, type Therapist, type Treatment } from "../lib/spa";
import AccentButton from "../components/AccentButton";
import Disclosure from "../components/Disclosure";
import Grid from "../components/Grid";
import Icon from "../components/Icon";
import ProductImage from "../components/ProductImage";
import Rating from "../components/Rating";
import TreatmentCard, { tintOf } from "../components/TreatmentCard";
import SplitHeading from "../motion/SplitHeading";

const big = "text-[length:var(--size-h1)] leading-[1.02] text-ink";

/**
 * THE HOME PAGE. Its first screen is the NAME — the header sets it across the
 * whole page — and under it two photographs side by side, each with a thin
 * frame drawn over it carrying one treatment's name and price; then a row of
 * small white cards that runs off the right edge, so it reads as a row that
 * continues.
 *
 * Then the story beside two pictures of different widths; the most booked
 * treatments on their tints; an editorial mosaic of the gallery at one
 * height; and one treatment in detail beside a photograph, with the page's
 * one warm button.
 */
export default function Home() {
  usePageMeta("pages.home.title", "pages.home.description");
  const treatments = useCollection<Treatment>("treatments", { where: { status: "live" }, pageSize: 12 }).items;
  const best = useCollection<Treatment>("treatments", { where: { status: "live", popular: true }, pageSize: 4 }).items;
  const kinds = useCollection<Category>("categories", { pageSize: 12 }).items;
  const kindOf = (id: string) => kinds.find((d) => d.id === id)?.name;
  const story = useList<string>("home.story.images").filter(Boolean);
  const mosaic = useCollection<GalleryItem>("gallery", { where: { featured: true }, pageSize: 3 }).items;
  const team = useCollection<Therapist>("therapists", { pageSize: 1 }).total;
  const menu = useCollection<Treatment>("treatments", { where: { status: "live" }, pageSize: 1 }).total;
  const reviews = useCollection<Review>("reviews", { pageSize: 200 });
  const stars = averageRating(reviews.items);
  const detail = useRecord<Treatment>("treatments", useContent<string>("home.detail.treatment")).item;
  // Each picture once on the page: the favourites have the hero and the best
  // sellers, the one in detail has its own band, and the rest of the menu runs
  // along the row that continues.
  const strip = treatments.filter((p) => !p.popular && p.id !== detail?.id);
  return (
    <>
      <T k="hero.headline" as="h1" className="sr-only" />
      <Hero lead={best.slice(0, 2)} kindOf={kindOf} />

      {/* The row that continues: small white cards, cut off by the screen's
          right edge. */}
      {strip.length > 0 && (
        <div data-drag="" className="-mr-[var(--gutter)] flex snap-x gap-4 overflow-x-auto py-6 pr-[var(--gutter)] [scrollbar-width:none]">
          {strip.map((p) => (
            <Link key={p.id} to={`/treatments/${p.id}`} data-record={`treatments:${p.id}`} data-testid={`strip-${p.id}`}
              className="flex w-[19rem] shrink-0 snap-start items-center gap-4 rounded bg-surface p-3 [--product-ground:transparent]">
              <span className={`block w-24 shrink-0 rounded-[var(--radius-sm)] ${tintOf(p.id, p.tint)}`}>
                <ProductImage src={p.image} alt={p.name} aspect="4/5" className="rounded-[var(--radius-sm)]" />
              </span>
              <span className="min-w-0">
                <span className="line-clamp-3 block break-words text-sm font-medium leading-snug text-ink">{p.name}</span>
                <span className="mt-3 block text-sm tabular-nums text-ink">{formatPrice(p.price)}</span>
                <span className="mt-0.5 block text-xs text-ink-soft">
                  <span className="tabular-nums">{lengthsOf(p).map((l) => l.minutes).join(" / ")}</span> <T k="home.minutes" />
                </span>
              </span>
            </Link>
          ))}
        </div>
      )}

      <section className="pt-14 lg:pt-20">
        <SplitHeading k="home.story.title" as="h2" className={`max-w-[16ch] ${big}`} />
        <div className="mt-10 flex flex-col gap-8 lg:flex-row lg:items-end lg:gap-6">
          <div className="lg:w-4/12">
            <T k="home.story.line" as="p" className="max-w-[34ch] text-sm italic leading-relaxed text-ink-soft" />
            <dl className="mt-8 flex max-w-[34ch] flex-wrap gap-x-8 gap-y-4 border-t border-line pt-5 text-xs text-ink-soft">
              <div><dd className="text-2xl font-medium tabular-nums text-ink" data-count="">{team}</dd><dt><T k="home.facts.team" /></dt></div>
              <div><dd className="text-2xl font-medium tabular-nums text-ink" data-count="">{menu}</dd><dt><T k="home.facts.menu" /></dt></div>
              {reviews.total > 0 && (
                <div><dd className="text-2xl font-medium tabular-nums text-ink"><span data-count="">{reviews.total}</span></dd><dt><T k="home.facts.reviews" /> {stars.toFixed(1)}</dt></div>
              )}
            </dl>
          </div>
          {/* Two pictures of different widths at one foot: a close-up beside a wide one. */}
          {story[0] && <Picture src={story[0]} alt="" width={700} height={780} className="aspect-[9/10] w-full object-cover lg:w-3/12" />}
          {story[1] && <Picture src={story[1]} alt="" width={1200} height={1000} className="aspect-[6/5] w-full object-cover lg:w-5/12" />}
        </div>
      </section>

      {best.length > 0 && (
        <section className="pt-20 lg:pt-28">
          <div className="mb-10 flex items-end justify-between gap-8">
            <Link to="/treatments" data-testid="best-all" className="inline-flex items-center gap-1.5 text-sm text-ink underline underline-offset-4">
              <T k="home.best.more" /><Icon name="next" size={16} />
            </Link>
            <T k="home.best.title" as="h2" className={`max-w-[11ch] text-right ${big}`} />
          </div>
          <Grid max={4}>{best.map((p) => <TreatmentCard key={p.id} treatment={p} kind={kindOf(p.category)} />)}</Grid>
        </section>
      )}

      <section className="pt-20 lg:pt-28">
        <div className="flex items-end justify-between gap-8 border-b border-line pb-4">
          <T k="home.mosaic.title" as="h2" className={big} />
          <T k="home.mosaic.aside" as="p" className="hidden max-w-[26ch] text-right text-xs leading-snug text-ink-soft md:block" />
        </div>
        <T k="home.mosaic.line" as="p" className="mt-5 max-w-[40ch] text-sm italic leading-relaxed text-ink-soft" />
        {/* THE MOSAIC: pictures of differing widths and ONE height, butted
            together with a small gap. */}
        {mosaic.length > 0 && (
          <div className="mt-10 flex flex-col gap-2 md:h-[26rem] md:flex-row">
            {mosaic.map((g, i) => (
              <Link key={g.id} to="/gallery" data-record={`gallery:${g.id}`} data-testid={i === 0 ? "mosaic-link" : undefined}
                className={`block min-w-0 md:h-full md:basis-0 ${["md:flex-[5]", "md:flex-[3]", "md:flex-[4]"][i]}`}>
                <Picture src={g.image} alt={g.caption ?? ""} width={1000} height={800} className="aspect-[4/3] w-full object-cover md:aspect-auto md:h-full" />
              </Link>
            ))}
          </div>
        )}
      </section>

      {detail && <Detail treatment={detail} kindOf={kindOf} />}
    </>
  );
}

/**
 * The hero: two photographs side by side on a quiet band, and over each a
 * thin FRAME carrying one treatment — its name large at the top, and along the
 * frame's foot what kind of care it is and what it costs. The frame is the
 * link. The photograph is the treatment the frame names: its second picture,
 * because its first is on the row just below.
 */
function Hero({ lead, kindOf }: { lead: Treatment[]; kindOf: (id: string) => string | undefined }) {
  const images = useList<string>("hero.images");
  if (lead.length === 0) return null;
  return (
    <section className="mx-[calc(var(--gutter)*-1)] flex flex-col bg-[var(--band)] md:flex-row">
      {lead.map((p, i) => {
        const src = p.image_back || images[i];
        return (
          <Link key={p.id} to={`/treatments/${p.id}`} data-record={`treatments:${p.id}`} data-testid={`hero-${p.id}`} data-tilt=""
            className="relative flex aspect-[4/5] flex-1 items-center justify-center overflow-hidden bg-[var(--photo-deep)] text-[var(--on-photo)] md:aspect-[5/6] lg:aspect-[16/9]">
            {src && <Picture src={src} alt="" loading="eager" motion="parallax" width={1100} height={1300} className="absolute inset-0 h-full w-full object-cover" />}
            <span className="relative flex h-[62%] w-[58%] flex-col justify-between border border-[var(--frame)] bg-[image:var(--frame-wash)] p-4 backdrop-blur-[2px] [text-shadow:0_0_2px_var(--frame-shadow),0_0_8px_var(--frame-shadow),0_0_22px_var(--frame-shadow)] lg:h-[84%] lg:w-[44%] lg:p-5">
              <span className="line-clamp-3 max-w-[9ch] break-words text-2xl leading-[1.02] tracking-tight lg:text-[2rem]">{p.name}</span>
              <span className="flex items-end justify-between gap-4 border-t border-[var(--frame)] pt-3 text-xs">
                <span className="font-medium"><T k="hero.kind" as="span" className="block font-normal" />{kindOf(p.category)}</span>
                <span className="text-right font-medium"><T k="hero.price" as="span" className="block font-normal" /><span className="tabular-nums">{formatPrice(p.price)}</span></span>
              </span>
            </span>
          </Link>
        );
      })}
    </section>
  );
}

/**
 * One treatment in detail: a tall photograph at the left; at the right, on
 * the soft band, a heading, the treatment's tile, its name and price with the
 * stars its guests gave it, the disclosure list a guest asks the next
 * questions of — and the page's one warm button.
 */
function Detail({ treatment: t, kindOf }: { treatment: Treatment; kindOf: (id: string) => string | undefined }) {
  const image = useContent("home.detail.image");
  const cancelHours = useCollection<{ id: string; cancel_hours: number }>("settings", { pageSize: 1 }).items[0]?.cancel_hours;
  const reviews = useCollection<Review>("reviews", { where: { treatment: t.id }, pageSize: 50 }).items;
  const lengths = lengthsOf(t);
  return (
    <section className="mx-[calc(var(--gutter)*-1)] mt-20 flex flex-col lg:mt-28 lg:flex-row">
      {image && <Picture src={image} alt="" width={1000} height={1300} className="aspect-[4/5] w-full object-cover lg:w-1/2" />}
      <div data-record={`treatments:${t.id}`} className="flex flex-1 flex-col gap-8 bg-[var(--accent-soft)] px-[var(--gutter)] py-12 lg:px-14">
        <T k="home.detail.title" as="h2" className={`max-w-[12ch] ${big}`} />
        <div className="flex flex-col gap-8 md:flex-row md:items-start">
          <Link to={`/treatments/${t.id}`} className="block w-48 shrink-0 [--product-ground:transparent]">
            <span className={`block rounded p-2 ${tintOf(t.id, t.tint)}`}>
              <ProductImage src={t.image} hover={t.image_back} alt={t.name} aspect="4/5" className="rounded-[var(--radius-sm)]" />
            </span>
          </Link>
          <div className="min-w-0 flex-1">
            <p className="flex items-baseline justify-between gap-4 text-xl text-ink">
              <span className="min-w-0 break-words">{t.name}</span>
              <span className="shrink-0 tabular-nums">{formatPrice(t.price)}</span>
            </p>
            <p className="mt-1 text-xs text-ink-soft">{kindOf(t.category)} · <span className="tabular-nums">{lengths.map((l) => l.minutes).join(" / ")}</span> <T k="home.minutes" /></p>
            {reviews.length > 0 && (
              <p className="mt-3 flex items-center gap-2 text-xs text-ink-soft">
                <Rating value={averageRating(reviews)} size={14} />
                <span className="tabular-nums">{averageRating(reviews).toFixed(1)}</span>
                <span>({reviews.length})</span>
              </p>
            )}
            <p className="mt-4 line-clamp-4 max-w-[44ch] break-words text-sm leading-relaxed text-ink-soft">{t.summary}</p>
          </div>
        </div>
        <Disclosure rows={[
          { label: <T k="home.detail.herbs" />, content: (t.herbs ?? []).join(", ") },
          { label: <T k="home.detail.cancel" />, content: cancelHours ? <span><T k="home.detail.cancel_before" /> <span className="tabular-nums">{cancelHours}</span> <T k="home.detail.cancel_hours" /></span> : null },
        ]} />
        <AccentButton to={`/book?treatment=${t.id}`} magnetic testid="detail-book">
          <Icon name="date" size={16} /><T k="home.detail.book" />
        </AccentButton>
      </div>
    </section>
  );
}
