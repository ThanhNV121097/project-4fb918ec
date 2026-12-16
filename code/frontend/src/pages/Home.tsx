import { Link } from "react-router-dom";
import { T, useContent, useList } from "../editable";
import { usePageMeta } from "../seo";
import { useCollection } from "../data";
import { Picture } from "../picture";
import { addToCart } from "../lib/cart";
import { formatPrice } from "../lib/format";
import type { Department, Product } from "../lib/shop";
import Grid from "../components/Grid";
import ProductCard, { tintOf } from "../components/ProductCard";
import ProductImage from "../components/ProductImage";

/** THE ACCENT BUTTON: a full-width rectangle in the one warm colour, white
 *  capitals on it. Once a screen, on the thing that buys. */
export const accentButton = "block w-full rounded-[var(--radius-sm)] bg-accent px-6 py-4 text-center text-xs font-medium uppercase tracking-[0.14em] text-accent-ink hover:opacity-90 disabled:opacity-50";
const big = "text-[length:var(--size-h1)] leading-[1.02] text-ink";

/**
 * THE HOME PAGE. Its first screen is the NAME — the header sets it across
 * the whole page — and under it two photographs side by side, each with a
 * thin frame drawn over it carrying one thing's name and price; then a row
 * of small white cards that runs off the right edge, so it reads as a row
 * that continues.
 *
 * Then the story beside two pictures of different widths; the best sellers
 * on their tints; an editorial mosaic of pictures at one height; and one
 * thing in detail beside a photograph, with the page's one warm button.
 *
 * Headings are large, tight and few. A band with nothing in it is not drawn.
 */
export default function Home() {
  usePageMeta("pages.home.title", "pages.home.description");
  const products = useCollection<Product>("products", { where: { status: "live" }, pageSize: 10 }).items;
  const best = useCollection<Product>("products", { where: { status: "live", deal: true }, pageSize: 4 }).items;
  const departments = useCollection<Department>("categories", { pageSize: 24 }).items;
  const kindOf = (id: string) => departments.find((d) => d.id === id)?.name;
  const story = useList<string>("home.story.images").filter(Boolean);
  const mosaic = useList<string>("home.mosaic.images").filter(Boolean);
  return (
    <>
      <T k="hero.headline" as="h1" className="sr-only" />
      <Hero lead={best.slice(0, 2)} kindOf={kindOf} />

      {/* The row that continues: small white cards, cut off by the screen's
          right edge. */}
      {products.length > 0 && (
        <div data-drag="" className="-mr-[var(--gutter)] flex snap-x gap-4 overflow-x-auto py-6 pr-[var(--gutter)] [scrollbar-width:none]">
          {products.map((p) => (
            <Link key={p.id} to={`/shop/${p.id}`} data-record={`products:${p.id}`} data-testid={`strip-${p.id}`}
              className="flex w-[19rem] shrink-0 snap-start items-center gap-4 rounded bg-surface p-3 [--product-ground:transparent]">
              <span className={`block w-24 shrink-0 rounded-[var(--radius-sm)] ${tintOf(p.id)}`}>
                <ProductImage src={p.image} alt={p.name} aspect="4/5" className="rounded-none" />
              </span>
              <span className="min-w-0">
                <span className="line-clamp-2 block text-sm font-medium leading-snug text-ink">{p.name}</span>
                <span className="mt-3 block text-sm tabular-nums text-ink">{formatPrice(p.price)}</span>
                <span className="mt-0.5 block truncate text-xs text-ink-soft">{kindOf(p.category)}</span>
              </span>
            </Link>
          ))}
        </div>
      )}

      <section className="pt-14 lg:pt-20">
        <T k="home.story.title" as="h2" className={`max-w-[16ch] ${big}`} />
        <div className="mt-10 flex flex-col gap-8 lg:flex-row lg:items-end lg:gap-6">
          <T k="home.story.line" as="p" className="max-w-[34ch] text-sm italic leading-relaxed text-ink-soft lg:w-4/12" />
          {/* Two pictures of different widths at one foot: a close-up beside
              a wide one. */}
          {story[0] && <Picture src={story[0]} alt="" width={700} height={780} className="aspect-[9/10] w-full object-cover lg:w-3/12" />}
          {story[1] && <Picture src={story[1]} alt="" width={1200} height={1000} className="aspect-[6/5] w-full object-cover lg:w-5/12" />}
        </div>
      </section>

      {best.length > 0 && (
        <section className="pt-20 lg:pt-28">
          <div className="mb-10 flex items-end justify-between gap-8">
            <Link to="/shop" data-testid="best-all" className="text-sm text-ink underline underline-offset-4"><T k="home.best.more" /></Link>
            <T k="home.best.title" as="h2" className={`max-w-[11ch] text-right ${big}`} />
          </div>
          <Grid max={4}>{best.map((p) => <ProductCard key={p.id} product={p} />)}</Grid>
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
            {mosaic.slice(0, 3).map((src, i) => (
              <Picture key={src} src={src} alt="" width={1000} height={800}
                className={`aspect-[4/3] w-full object-cover md:aspect-auto md:h-full ${["md:w-5/12", "md:w-3/12", "md:w-4/12"][i]}`} />
            ))}
          </div>
        )}
      </section>

      {best[0] && <Detail product={best[0]} />}
    </>
  );
}

/**
 * The hero: two photographs side by side on a quiet band, and over each a
 * thin FRAME carrying one thing — its name large at the top, and along the
 * frame's foot what kind it is and what it costs. The frame is the link.
 * With no photograph the band is the tint alone with the frame on it.
 *
 * THE PHOTOGRAPH IS THE THING THE FRAME NAMES: its second picture
 * (image_back — in use, opened, in its place), because its first is on the
 * row just below and one picture twice on a page is a page with fewer
 * pictures than it looks. hero.images is what stands there only when the
 * thing has no second picture. Run 5eb5dd01 named two teas over a stranger's
 * teapot and a cup beside some asters, which is what this look did when the
 * hero's pictures were content and not the records'. data-record makes the
 * walk read it as that record's picture, not as a scene.
 */
function Hero({ lead, kindOf }: { lead: Product[]; kindOf: (id: string) => string | undefined }) {
  const images = useList<string>("hero.images");
  if (lead.length === 0) return null;
  return (
    <section className="mx-[calc(var(--gutter)*-1)] flex flex-col bg-[var(--band)] md:flex-row">
      {lead.map((p, i) => {
        const src = p.image_back || images[i];
        return (
        <Link key={p.id} to={`/shop/${p.id}`} data-record={`products:${p.id}`} data-testid={`hero-${p.id}`} data-tilt=""
          className="relative flex aspect-[4/5] flex-1 items-center justify-center overflow-hidden bg-[var(--photo-deep)] text-[var(--on-photo)] md:aspect-[5/6] lg:aspect-[7/5]">
          {src && <Picture src={src} alt="" loading="eager" motion="parallax" width={1100} height={1300} className="absolute inset-0 h-full w-full object-cover" />}
          <span className="relative flex h-[62%] w-[58%] flex-col lg:h-[78%] lg:w-[44%] justify-between border border-[var(--frame)] bg-[var(--frame-fill)] p-4 backdrop-blur-[3px] [text-shadow:0_0_2px_var(--frame-shadow),0_0_8px_var(--frame-shadow),0_0_22px_var(--frame-shadow)] lg:p-5">
            <span className="max-w-[8ch] text-2xl leading-[1.02] tracking-tight lg:text-[2rem]">{p.name}</span>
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

/** One thing in detail: a tall photograph at the left; at the right a
 *  heading, the thing itself on the page, its name and price — and the one
 *  warm button on this page. */
function Detail({ product }: { product: Product }) {
  const image = useContent("home.detail.image");
  return (
    <section className="mx-[calc(var(--gutter)*-1)] mt-20 flex flex-col lg:mt-28 lg:flex-row">
      {image && <Picture src={image} alt="" width={1000} height={1300} className="aspect-[4/5] w-full object-cover lg:w-1/2" />}
      <div data-record={`products:${product.id}`} className="flex flex-1 flex-col items-center justify-between gap-8 px-[var(--gutter)] py-12 text-center">
        <T k="home.detail.title" as="h2" className={`max-w-[10ch] ${big}`} />
        <Link to={`/shop/${product.id}`} className="block w-64 [--product-ground:transparent]">
          <ProductImage src={product.image} hover={product.image_back} alt={product.name} aspect="4/5" className="rounded-none" />
        </Link>
        <div className="w-full max-w-[22rem]">
          <p className="flex items-baseline justify-between gap-4 text-sm text-ink">
            <span>{product.name}</span><span className="tabular-nums">{formatPrice(product.price)}</span>
          </p>
          <button type="button" data-testid="detail-add" data-magnetic="" className={`mt-4 ${accentButton}`}
            onClick={() => addToCart({ id: product.id, name: product.name, price: product.price, image: product.image })}>
            <T k="pages.product.add" />
          </button>
        </div>
      </div>
    </section>
  );
}
