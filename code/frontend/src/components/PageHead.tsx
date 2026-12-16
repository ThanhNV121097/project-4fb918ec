import type { ReactNode } from "react";
import SplitHeading from "../motion/SplitHeading";

/** The big, tight heading every page under the home page opens on: the
 *  template's way of heading a list, with a small line at the right end and a
 *  hairline under both. */
export const bigType = "text-[length:var(--size-h1)] leading-[1.02] text-ink";

export default function PageHead({ k, aside, children, className = "" }: {
  k: string;
  aside?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <header className={`pt-10 lg:pt-14 ${className}`}>
      <div className="flex flex-col gap-4 border-b border-line pb-5 md:flex-row md:items-end md:justify-between md:gap-10">
        <SplitHeading k={k} as="h1" className={`${bigType} max-w-[14ch] md:max-w-none`} />
        {aside && <div className="max-w-[34ch] text-sm leading-snug text-ink-soft md:text-right">{aside}</div>}
      </div>
      {children}
    </header>
  );
}
