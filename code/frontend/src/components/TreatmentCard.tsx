import { Link } from "react-router-dom";
import { T, useContent } from "../editable";
import { formatPrice } from "../lib/format";
import { lengthsOf, type Treatment } from "../lib/spa";
import Icon from "./Icon";
import ProductImage from "./ProductImage";

// Written out whole so Tailwind finds every class in the source.
const TINTS = ["bg-[var(--tint-1)]", "bg-[var(--tint-2)]", "bg-[var(--tint-3)]", "bg-[var(--tint-4)]"] as const;

/** Which tint something stands on: the one its record names (1–4), else one worked out from its id; the same wherever it is shown. */
export function tintOf(id: string, tint?: number): string {
  if (tint && tint >= 1 && tint <= TINTS.length) return TINTS[tint - 1];
  let sum = 0;
  for (const ch of id) sum += ch.charCodeAt(0);
  return TINTS[sum % TINTS.length];
}

/**
 * THE PASTEL TILE: a rounded panel filled with ONE pale tint — lotus pink,
 * celadon, butter, peach — with the photograph mounted on it like a print on
 * card, and the name, the one line and the price in small type underneath.
 * A small calendar button at its top right books it. Four to a row.
 *
 * Each treatment keeps its own tint wherever it is shown, so the list reads
 * the same on the home page, in the catalogue and on its related row.
 */
export default function TreatmentCard({ treatment: t, kind }: { treatment: Treatment; kind?: string }) {
  const bookLabel = useContent("card.book");
  const lengths = lengthsOf(t);
  return (
    <article data-record={`treatments:${t.id}`} data-tilt="" className={`relative flex h-full flex-col rounded p-2.5 ${tintOf(t.id, t.tint)}`}>
      <Link to={`/treatments/${t.id}`} data-testid={`card-${t.id}`} className="group flex flex-1 flex-col">
        <ProductImage src={t.image} hover={t.image_back} alt={t.name} aspect="4/5" className="rounded-[var(--radius-sm)]" />
        <span className="mt-3 flex flex-col gap-0.5 px-1 text-[0.9375rem] text-ink sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
          <span className="line-clamp-2 min-w-0 break-words font-medium underline-offset-4 group-hover:underline">{t.name}</span>
          <span className="shrink-0 tabular-nums">
            {lengths.length > 1 && <T k="card.from" className="mr-1 text-[0.8125rem] text-ink-soft" />}
            {formatPrice(t.price)}
          </span>
        </span>
        <span className="mt-1 line-clamp-2 min-w-0 break-words px-1 text-[0.8125rem] leading-snug text-ink-soft">{t.summary}</span>
        <span className="mt-auto flex flex-wrap items-center gap-x-1.5 px-1 pt-3 text-[0.8125rem] text-ink">
          <Icon name="hours" size={14} />
          <span className="tabular-nums">{lengths.map((l) => l.minutes).join(" / ")}</span>
          {kind && <span className="text-ink-soft">· {kind}</span>}
        </span>
      </Link>
      <Link to={`/book?treatment=${t.id}`} aria-label={`${bookLabel} ${t.name}`} data-testid={`book-${t.id}`}
        className="absolute right-5 top-5 grid h-8 w-8 place-items-center rounded-[var(--radius-sm)] bg-surface text-ink hover:bg-accent hover:text-accent-ink">
        <Icon name="date" size={15} />
      </Link>
    </article>
  );
}
