import { useLayoutEffect, useRef, useState } from "react";
import { T, useContent } from "../editable";

/**
 * THE NAME, AS WIDE AS THE PAGE: one word or one short name set in a single
 * line across the whole measure, as large as the measure allows. It is this
 * look's first screen and it is repeated once at the foot of every page.
 *
 * The size is MEASURED, because it depends on the word: the line is laid out
 * once, its width compared with its box's, and the type scaled to fit — again
 * when the fonts land and whenever the box changes width. Until it has been
 * measured it is drawn at a size that suits about ten letters.
 */
export default function FitWord({ k, className = "" }: { k: string; className?: string }) {
  const box = useRef<HTMLParagraphElement>(null);
  const text = useContent(k);
  const [size, setSize] = useState<number>();
  useLayoutEffect(() => {
    const el = box.current;
    const word = el?.firstElementChild as HTMLElement | null;
    if (!el || !word) {
      return;
    }
    const fit = () => {
      const now = parseFloat(getComputedStyle(word).fontSize);
      if (word.scrollWidth > 0 && now > 0) {
        setSize(Math.floor((now * el.clientWidth) / word.scrollWidth));
      }
    };
    fit();
    const seen = new ResizeObserver(fit);
    // The word is watched as well as its box: when Inter lands and the line grows,
    // the box does not move, so only the word's own width says it has to be re-fit.
    seen.observe(el);
    seen.observe(word);
    void document.fonts?.ready.then(fit);
    // ready can resolve before Inter is even requested; loadingdone fires when it lands.
    document.fonts?.addEventListener?.("loadingdone", fit);
    return () => {
      seen.disconnect();
      document.fonts?.removeEventListener?.("loadingdone", fit);
    };
  }, [text]);
  return (
    <p ref={box} aria-hidden="true" style={size ? { fontSize: `${size}px` } : undefined}
      className={`overflow-hidden whitespace-nowrap pb-[0.16em] font-display text-[17vw] font-medium leading-[0.92] tracking-[-0.05em] text-ink ${className}`}>
      <T k={k} as="span" className="inline-block" />
    </p>
  );
}
