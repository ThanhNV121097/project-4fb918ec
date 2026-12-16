import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link } from "react-router-dom";

/** THE ACCENT BUTTON: a full-width rectangle in the one warm colour, white
 *  capitals on it. Once a screen, on the thing that books. */
export const accentClass =
  "inline-flex w-full items-center justify-center gap-2.5 rounded-[var(--radius-sm)] bg-accent px-6 py-4 text-center text-xs font-medium uppercase tracking-[0.14em] text-accent-ink hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";

type Common = { children: ReactNode; className?: string; magnetic?: boolean; testid?: string };

/** A link when it has `to`, a button when it has not; the same rectangle. */
export default function AccentButton(
  props: Common & ({ to: string } | (ButtonHTMLAttributes<HTMLButtonElement> & { to?: undefined })),
) {
  const { children, className = "", magnetic = false, testid } = props;
  const classes = `${accentClass} ${className}`;
  const lean = magnetic ? { "data-magnetic": "" } : {};
  if (props.to !== undefined) {
    return <Link to={props.to} data-testid={testid} {...lean} className={classes}>{children}</Link>;
  }
  const { to: _to, children: _c, className: _k, magnetic: _m, testid: _t, ...rest } = props;
  void _to; void _c; void _k; void _m; void _t;
  return <button type="button" data-testid={testid} {...lean} {...rest} className={classes}>{children}</button>;
}
