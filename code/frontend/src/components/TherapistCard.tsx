import { Link } from "react-router-dom";
import { T } from "../editable";
import { daysLabel, initialOf, shortName, type Category, type Therapist } from "../lib/spa";
import Icon from "./Icon";
import { tintOf } from "./TreatmentCard";

/**
 * A therapist, on a tile of their own tint. There is no photograph of them
 * yet, so the tile carries the initial of their given name in the display
 * face — which is honest, and stays right when a photograph is added.
 */
export default function TherapistCard({ therapist: p, kinds }: { therapist: Therapist; kinds: readonly Category[] }) {
  const does = (p.categories ?? []).map((c) => kinds.find((k) => k.id === c)?.name).filter(Boolean);
  return (
    <article data-record={`therapists:${p.id}`} className={`flex h-full flex-col rounded p-2.5 ${tintOf(p.id)}`}>
      <div aria-hidden="true" className="relative grid aspect-[4/5] place-items-center overflow-hidden rounded-[var(--radius-sm)] bg-surface/55">
        <span className="font-display text-[9rem] font-medium leading-none tracking-[-0.06em] text-ink">{initialOf(p.name)}</span>
        {p.joined ? <span className="absolute bottom-3 left-3 text-xs tabular-nums text-ink-soft"><T k="team.since" /> {p.joined}</span> : null}
      </div>
      <div className="flex flex-1 flex-col px-1 pt-3">
        <h3 className="line-clamp-2 break-words text-lg leading-tight text-ink">{shortName(p.name)}</h3>
        <p className="mt-0.5 line-clamp-2 break-words text-[0.8125rem] text-ink-soft">{p.role}</p>
        {p.bio && <p className="mt-3 line-clamp-4 break-words text-[0.8125rem] leading-relaxed text-ink">{p.bio}</p>}
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {does.map((n) => (<li key={n} className="rounded-full bg-surface px-2.5 py-1 text-[11px] text-ink">{n}</li>))}
        </ul>
        <p className="mt-auto flex items-start gap-1.5 pt-4 text-[0.8125rem] text-ink">
          <Icon name="hours" size={14} className="mt-0.5" />
          <span className="tabular-nums">{daysLabel(p.days)} · {p.shift_start}–{p.shift_end}</span>
        </p>
        <Link to={`/book?therapist=${p.id}`} data-testid={`book-with-${p.id}`}
          className="mt-3 inline-flex items-center gap-1.5 self-start text-xs font-medium text-ink underline underline-offset-4 hover:text-accent">
          <T k="team.book" /><Icon name="next" size={14} />
        </Link>
      </div>
    </article>
  );
}
