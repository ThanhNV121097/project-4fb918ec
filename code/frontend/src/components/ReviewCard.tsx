import { formatDate } from "../lib/format";
import type { Review } from "../lib/spa";
import Rating from "./Rating";

/** One guest's words: stars, what they said, their first name and the month. */
export default function ReviewCard({ review: r, treatment }: { review: Review; treatment?: string }) {
  return (
    <figure data-record={`reviews:${r.id}`} className="flex h-full flex-col gap-4 rounded bg-surface p-5">
      <Rating value={r.rating} size={14} />
      <blockquote className="line-clamp-5 min-w-0 break-words text-sm leading-relaxed text-ink">{r.body}</blockquote>
      <figcaption className="mt-auto flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-line pt-3 text-xs text-ink-soft">
        <span className="min-w-0 break-words font-medium text-ink">{r.name}</span>
        <span className="tabular-nums">{formatDate(r.date, "medium")}</span>
        {treatment && <span className="w-full break-words">{treatment}</span>}
      </figcaption>
    </figure>
  );
}
