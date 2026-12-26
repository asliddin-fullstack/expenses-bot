import { donutArcs, starPath } from './chart-math';

/** Theme colours, so the ring reads in light and dark. Neighbours differ in lightness, not only in hue. */
export const SLICE_COLORS = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => `var(--c${i})`);

/** Category ring: one slice per category, small gaps between them. */
export function Donut({ values, size = 148, label }: { values: number[]; size?: number; label: string }) {
  const r = size / 2 - 10;
  const arcs = donutArcs(values, r, 0.035);
  return (
    <svg className="donut" width={size} height={size} viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`} role="img" aria-label={label}>
      <circle r={r} fill="none" stroke="var(--track)" strokeWidth={18} />
      {arcs.map((a) => (
        <path key={a.index} d={a.d} fill="none" stroke={SLICE_COLORS[a.index % SLICE_COLORS.length]} strokeWidth={18} />
      ))}
    </svg>
  );
}

/** The app mark: the same girih star, on its own. */
export function StarMark({ size = 88 }: { size?: number }) {
  const r = size / 2 - 4;
  return (
    <svg className="star-mark" width={size} height={size} viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`} aria-hidden="true">
      <path d={starPath(r, r * 0.7)} fill="none" stroke="var(--gold)" strokeWidth={2} strokeLinejoin="round" />
      <path d={starPath(r * 0.5, r * 0.35)} fill="var(--gold)" opacity={0.9} />
    </svg>
  );
}

/** The faint star in the corner of the month card. */
export function TileStar({ size = 230 }: { size?: number }) {
  const r = size / 2 - 2;
  return (
    <svg className="hero-tile" width={size} height={size} viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`} aria-hidden="true" fill="none" stroke="#fff" strokeWidth={2} strokeLinejoin="round">
      <path d={starPath(r, r * 0.62)} />
      <circle r={r * 0.34} />
      <path d={starPath(r * 0.5, r * 0.3)} />
    </svg>
  );
}
