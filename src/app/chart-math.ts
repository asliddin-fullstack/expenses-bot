/** Pure geometry for the SVG charts (centre at 0,0). */
const pt = (r: number, a: number) => `${(r * Math.cos(a)).toFixed(3)} ${(r * Math.sin(a)).toFixed(3)}`;

/** Ring segments as stroke paths; `gap` is the empty angle (radians) between segments. Zero values are skipped. */
export function donutArcs(values: number[], radius: number, gap: number): { d: string; index: number }[] {
  const total = values.reduce((s, v) => s + Math.max(0, v), 0);
  const items = values.map((v, index) => ({ v, index })).filter((x) => x.v > 0);
  if (!total || !items.length) return [];
  if (items.length === 1) {
    const r = radius;
    return [{ index: items[0].index, d: `M ${pt(r, -Math.PI / 2)} A ${r} ${r} 0 1 1 ${pt(r, Math.PI / 2)} A ${r} ${r} 0 1 1 ${pt(r, -Math.PI / 2)}` }];
  }
  let start = -Math.PI / 2;
  return items.map(({ v, index }) => {
    const sweep = (v / total) * Math.PI * 2;
    const g = Math.min(gap, sweep * 0.4);
    const a0 = start + g / 2;
    const a1 = start + sweep - g / 2;
    start += sweep;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    return { index, d: `M ${pt(radius, a0)} A ${radius} ${radius} 0 ${large} 1 ${pt(radius, a1)}` };
  });
}

/** Eight-point star (as in girih tilework): 16 corners alternating outer and inner radius. */
export function starPath(outer: number, inner: number): string {
  const corners = Array.from({ length: 16 }, (_, i) => pt(i % 2 ? inner : outer, -Math.PI / 2 + (i * Math.PI) / 8));
  return `M ${corners[0]} ${corners.slice(1).map((c) => `L ${c}`).join(' ')} Z`;
}
