import { describe, expect, it } from 'vitest';
import { dueDates, nextAfter } from '../../src/shared/recurring';

describe('nextAfter', () => {
  it('keeps the day of the month, using the last day of shorter months', () => {
    expect(nextAfter('2027-01-31', 'month', '2027-01-31')).toBe('2027-02-28');
    expect(nextAfter('2027-01-31', 'month', '2027-02-28')).toBe('2027-03-31');
    expect(nextAfter('2026-12-15', 'month', '2026-12-15')).toBe('2027-01-15');
  });
  it('steps weeks and years', () => {
    expect(nextAfter('2026-12-26', 'week', '2026-12-26')).toBe('2027-01-02');
    expect(nextAfter('2028-02-29', 'year', '2028-02-29')).toBe('2029-02-28');
    expect(nextAfter('2028-02-29', 'year', '2031-02-28')).toBe('2032-02-29');
  });
});

describe('dueDates', () => {
  it('lists every date from the next one up to today, and the one after', () => {
    expect(dueDates('2026-10-05', '2026-10-05', 'month', '2026-12-26')).toEqual({ dates: ['2026-10-05', '2026-11-05', '2026-12-05'], next: '2027-01-05' });
    expect(dueDates('2026-10-05', '2027-01-05', 'month', '2026-12-26')).toEqual({ dates: [], next: '2027-01-05' });
  });
  it('stops after a cap, so a very old rule cannot flood the books', () => {
    const r = dueDates('2020-01-01', '2020-01-01', 'week', '2026-12-26', 10);
    expect(r.dates).toHaveLength(10);
    expect(r.next).toBe(nextAfter('2020-01-01', 'week', r.dates[9]));
  });
});
