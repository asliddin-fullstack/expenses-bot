import { donutArcs, starPath } from './chart-math';

export const SLICE_COLORS = ['#E3B341', '#3CC4B9', '#E36B5D', '#8C9BEF', '#D98FC4', '#9FD36B', '#F0E3B8', '#5E86D6'];

/** Category ring with a girih star at its centre. */
export function Donut({ values, size = 196 }: { values: number[]; size?: number }) {
  const r = size / 2 - 14;
  const arcs = donutArcs(values, r, 0.06);
  return (
    <svg className="donut" width={size} height={size} viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`} role="img" aria-label="Spending by category">
      <circle r={r} fill="none" stroke="var(--track)" strokeWidth={14} />
      {arcs.map((a) => (
        <path key={a.index} d={a.d} fill="none" stroke={SLICE_COLORS[a.index % SLICE_COLORS.length]} strokeWidth={14} strokeLinecap="round" />
      ))}
      <path d={starPath(r * 0.55, r * 0.38)} fill="none" stroke="var(--gold)" strokeWidth={1.5} strokeLinejoin="round" opacity={0.9} />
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
