import type { CSSProperties } from 'react';

/** A capacity gauge, using the same SVG track-and-arc pattern as ProgressRing. */
export function LoadRing({ percentage }: { percentage: number | null }) {
  if (percentage === null) return null;
  const amount = Math.max(0, Math.min(100, percentage));
  const color = percentage > 100 ? 'var(--late-dark)' : percentage <= 70 ? 'var(--muted)' : `color-mix(in srgb, var(--warn) ${Math.min(100, (percentage - 70) * 4)}%, var(--muted))`;
  return <svg className="loadring" viewBox="0 0 20 20" role="img" aria-label={`${percentage}%`} style={{ color } as CSSProperties}>
    <circle className="ring-track" cx="10" cy="10" r="8" fill="none" />
    <circle className="ring-arc" cx="10" cy="10" r="8" fill="none" stroke="currentColor" strokeDasharray={`${amount} ${100 - amount}`} pathLength="100" transform="rotate(-90 10 10)" />
  </svg>;
}
