import { T, useContent, useList } from "../editable";
import { usePageMeta } from "../seo";
import { useCollection } from "../data";
import { Picture } from "../picture";
import { averageRating, type Category, type Review, type Therapist, type Treatment } from "../lib/spa";
import AccentButton from "../components/AccentButton";
import Grid from "../components/Grid";
import Icon from "../components/Icon";
import PageHead from "../components/PageHead";
import Rating from "../components/Rating";
import ReviewCard from "../components/ReviewCard";
import TherapistCard from "../components/TherapistCard";

/**
 * WHO IS BEHIND IT: a photograph with the frame laid over it saying where and
 * since when; the story in three short paragraphs; the six therapists on
 * their tints; and what guests said, with the stars worked out from the
 * reviews and not typed.
 */
export default function About() {
  usePageMeta("pages.about.title", "pages.about.description");
  const image = useContent("pages.about.image");
  const paragraphs = useList<string>("pages.about.story");
  const team = useCollection<Therapist>("therapists", { pageSize: 12 });
  const kinds = useCollection<Category>("categories", { pageSize: 12 }).items;
  const reviews = useCollection<Review>("reviews", { sort: "-date", pageSize: 200 });
  const treatments = useCollection<Treatment>("treatments", { pageSize: 100 }).items;
  const stars = averageRating(reviews.items);
  return (
    <div className="pb-8">
      <PageHead k="pages.about.heading" aside={<T k="pages.about.aside" />} />

      <section className="relative mx-[calc(var(--gutter)*-1)] mt-8 flex min-h-[30rem] items-center justify-center overflow-hidden bg-[var(--photo-deep)] text-[var(--on-photo)] md:justify-start md:px-[calc(var(--gutter)+4rem)]">
        {image && <Picture src={image} alt="" loading="eager" motion="parallax" width={1800} height={900} className="absolute inset-0 h-full w-full object-cover" />}
        <div className="relative flex h-[22rem] w-[78%] max-w-[24rem] flex-col justify-between border border-[var(--frame)] bg-[image:var(--frame-wash)] p-5 backdrop-blur-[2px] [text-shadow:0_0_2px_var(--frame-shadow),0_0_8px_var(--frame-shadow),0_0_22px_var(--frame-shadow)]">
          <T k="pages.about.frame_title" className="max-w-[9ch] text-3xl leading-[1.02] tracking-tight" />
          <span className="flex items-end justify-between gap-4 border-t border-[var(--frame)] pt-3 text-xs">
            <span><T k="pages.about.frame_left" className="block font-normal" /><span className="font-medium tabular-nums">{team.total}</span></span>
            <span className="text-right"><T k="pages.about.frame_right" className="block font-normal" /><T k="pages.about.frame_year" className="font-medium tabular-nums" /></span>
          </span>
        </div>
      </section>

      <section className="grid gap-8 pt-16 lg:grid-cols-[1fr_1fr] lg:gap-16 lg:pt-24">
        <T k="pages.about.story_title" as="h2" className="max-w-[14ch] text-[length:var(--size-h2)] leading-[1.04] text-ink" />
        <div className="flex max-w-[62ch] flex-col gap-5 text-[15px] leading-relaxed text-ink">
          {paragraphs.map((p, i) => <T key={i} k={`pages.about.story.${i}`} as="p" />)}
        </div>
      </section>

      <section className="pt-20 lg:pt-28">
        <div className="mb-8 flex items-end justify-between gap-8 border-b border-line pb-4">
          <T k="pages.about.team_title" as="h2" className="max-w-[12ch] text-[length:var(--size-h2)] leading-[1.04] text-ink" />
          <T k="pages.about.team_aside" as="p" className="hidden max-w-[28ch] text-right text-xs leading-snug text-ink-soft md:block" />
        </div>
        <Grid max={3} phone={1}>{team.items.map((p) => <TherapistCard key={p.id} therapist={p} kinds={kinds} />)}</Grid>
      </section>

      {reviews.total > 0 && (
        <section className="pt-20 lg:pt-28">
          <div className="mb-8 flex flex-col gap-4 border-b border-line pb-4 md:flex-row md:items-end md:justify-between">
            <T k="pages.about.guests_title" as="h2" className="max-w-[12ch] text-[length:var(--size-h2)] leading-[1.04] text-ink" />
            <p className="flex items-center gap-3 text-sm text-ink-soft">
              <Rating value={stars} size={16} />
              <span className="text-2xl font-medium tabular-nums text-ink">{stars.toFixed(1)}</span>
              <span><span className="tabular-nums">{reviews.total}</span> <T k="pages.about.guests_count" /></span>
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {reviews.items.slice(0, 6).map((r) => <ReviewCard key={r.id} review={r} treatment={treatments.find((t) => t.id === r.treatment)?.name} />)}
          </div>
        </section>
      )}

      <section className="mt-20 flex flex-col gap-6 border-t border-line pt-10 lg:mt-28 lg:flex-row lg:items-center lg:justify-between">
        <T k="pages.about.cta_title" as="h2" className="max-w-[16ch] text-[length:var(--size-h2)] leading-[1.04] text-ink" />
        <div className="w-full max-w-sm"><AccentButton to="/book" magnetic testid="about-book"><Icon name="date" size={16} /><T k="pages.about.cta" /></AccentButton></div>
      </section>
    </div>
  );
}
