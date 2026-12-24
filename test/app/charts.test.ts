import { describe, expect, it } from 'vitest';
import { donutArcs, starPath } from '../../src/app/chart-math';

describe('donutArcs', () => {
  it('makes one arc per non-zero value', () => {
    const arcs = donutArcs([1, 1], 40, 0.05);
    expect(arcs.map((a) => a.index)).toEqual([0, 1]);
    expect(arcs[0].d).toMatch(/^M /);
  });
  it('skips zero values', () => {
    expect(donutArcs([0, 5], 40, 0.05).map((a) => a.index)).toEqual([1]);
  });
  it('returns nothing for no values', () => {
    expect(donutArcs([], 40, 0.05)).toEqual([]);
    expect(donutArcs([0, 0], 40, 0.05)).toEqual([]);
  });
  it('draws a full ring for a single value', () => {
    const [arc] = donutArcs([3], 40, 0.05);
    expect(arc.d.match(/A /g)).toHaveLength(2);
  });
});

describe('starPath', () => {
  it('draws an eight-point star with 16 corners', () => {
    expect(starPath(20, 10).match(/L /g)).toHaveLength(15);
  });
});
