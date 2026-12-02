import { useId } from 'react';

/** A gold star that shines gently. Motion stops for people who ask for reduced motion. */
const PALETTE = {
  gold: { stops: ['#fde68a', '#f59e0b', '#b45309'], stroke: '#b45309', shadow: 'drop-shadow-[0_2px_6px_rgba(234,179,8,0.45)]', spark: ['bg-amber-200', 'bg-amber-300'] },
  blue: { stops: ['#bae6fd', '#38bdf8', '#0369a1'], stroke: '#0369a1', shadow: 'drop-shadow-[0_2px_6px_rgba(14,165,233,0.45)]', spark: ['bg-sky-200', 'bg-sky-300'] },
} as const;

export function DriverStar({ size = 56, className = '', variant = 'gold' }: { size?: number; className?: string; variant?: 'gold' | 'blue' }) {
  const id = useId().replace(/:/g, '');
  const p = PALETTE[variant];
  return (
    <span className={`star-badge relative inline-flex shrink-0 items-center justify-center ${className}`} style={{ width: size, height: size }} aria-hidden>
      <svg viewBox="0 0 64 64" width={size} height={size} className={`star-float ${p.shadow}`}>
        <defs>
          <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={p.stops[0]} />
            <stop offset="0.5" stopColor={p.stops[1]} />
            <stop offset="1" stopColor={p.stops[2]} />
          </linearGradient>
          <clipPath id={`c${id}`}>
            <path d="M32 4l8.6 17.4 19.2 2.8-13.9 13.5 3.3 19.1L32 47.8 14.8 56.8l3.3-19.1L4.2 24.2l19.2-2.8z" />
          </clipPath>
        </defs>
        <path d="M32 4l8.6 17.4 19.2 2.8-13.9 13.5 3.3 19.1L32 47.8 14.8 56.8l3.3-19.1L4.2 24.2l19.2-2.8z" fill={`url(#g${id})`} stroke={p.stroke} strokeWidth="1.5" strokeLinejoin="round" />
        <g clipPath={`url(#c${id})`}>
          <rect className="star-shine" x="-30" y="-10" width="16" height="90" fill="white" opacity="0.65" transform="rotate(20 32 32)" />
        </g>
      </svg>
      <span className={`star-spark absolute -right-0.5 top-1 h-1.5 w-1.5 rounded-full ${p.spark[0]}`} />
      <span className={`star-spark absolute -left-0.5 bottom-3 h-1 w-1 rounded-full ${p.spark[1]}`} style={{ animationDelay: '1.1s' }} />
    </span>
  );
}
