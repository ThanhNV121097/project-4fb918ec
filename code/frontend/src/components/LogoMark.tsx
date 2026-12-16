/**
 * The mark: a lotus seen from the side, three petals over a waterline. Drawn
 * for Sen Trắng (white lotus), in currentColor so it follows the ink.
 * public/favicon.svg is the same drawing.
 */
export default function LogoMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round">
      <path d="M16 4c4.2 5.2 4.2 12.6 0 19.5C11.8 16.6 11.8 9.2 16 4Z" />
      <path d="M5 10.5c6.4.6 9.7 5.6 11 13C9.600 23.500 5 18.800 5 10.500Z" />
      <path d="M27 10.5c-6.400.6-9.700 5.600-11 13 6.400 0 11-4.700 11-13Z" />
      <path d="M7 28h18" />
    </svg>
  );
}
