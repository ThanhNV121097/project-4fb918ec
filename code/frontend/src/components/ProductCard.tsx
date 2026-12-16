import { Link } from "react-router-dom";
import Icon from "./Icon";
import ProductImage from "./ProductImage";
import { addToCart } from "../lib/cart";
import { formatPrice } from "../lib/format";
import type { Product } from "../lib/shop";

// Written out whole so Tailwind finds every class in the source.
const TINTS = ["bg-[var(--tint-1)]", "bg-[var(--tint-2)]", "bg-[var(--tint-3)]", "bg-[var(--tint-4)]"] as const;

/** Which tint a thing stands on: its own, the same wherever it is shown. */
export function tintOf(id: string): string {
  let sum = 0;
  for (const ch of id) sum += ch.charCodeAt(0);
  return TINTS[sum % TINTS.length];
}

/**
 * THE PASTEL TILE: a panel filled with ONE pale tint — lilac, pale blue,
 * butter, peach — with the thing standing on it and a small bag button at
 * its top right; and under the tile, in small type, the name at the left and
 * the price at the right. Four to a row.
 *
 * Pictures keep their backgrounds (nothing is cut out, 2026-11-16): the
 * photograph fills the tile, best the thing on a plain pale backdrop close to
 * its tint. Each thing keeps its own tint wherever it is
 * shown, so the shop reads the same on the home page and in the catalogue.
 */
export default function ProductCard({ product }: { product: Product }) {
  return (
    <article data-record={`products:${product.id}`} className="relative">
      <Link to={`/shop/${product.id}`} data-testid={`card-${product.id}`} className="group block">
        <span className={`block ${tintOf(product.id)} [--product-ground:transparent]`}>
          <ProductImage src={product.image} hover={product.image_back} alt={product.name} aspect="1/1" className="rounded-none" />
        </span>
        <span className="mt-2.5 flex items-baseline justify-between gap-3 border-b border-line pb-2.5 text-xs text-ink">
          <span className="line-clamp-1 underline-offset-4 group-hover:underline">{product.name}</span>
          <span className="shrink-0 tabular-nums">{formatPrice(product.price)}</span>
        </span>
      </Link>
      <button type="button" aria-label={`Add ${product.name} to the bag`} data-testid={`add-${product.id}`}
        onClick={() => addToCart({ id: product.id, name: product.name, price: product.price, image: product.image })}
        className="absolute right-2.5 top-2.5 grid h-7 w-7 place-items-center rounded-[var(--radius-sm)] bg-surface text-ink hover:bg-accent hover:text-accent-ink">
        <Icon name="bag" size={14} />
      </button>
    </article>
  );
}
