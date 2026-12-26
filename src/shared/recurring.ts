export type Every = 'week' | 'month' | 'year';
export const EVERY: Every[] = ['week', 'month', 'year'];

const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
const parts = (s: string) => s.split('-').map(Number) as [number, number, number];

/** The k-th date of a rule that started on `start` (k = 0 is the start). Month and year steps keep
 *  the start's day of the month, falling back to the last day of a shorter month. */
function occurrence(start: string, every: Every, k: number): string {
  const [y, m, d] = parts(start);
  if (every === 'week') return iso(y, m - 1, d + 7 * k);
  const total = m - 1 + k * (every === 'year' ? 12 : 1);
  const ny = y + Math.floor(total / 12);
  const nm = ((total % 12) + 12) % 12;
  return iso(ny, nm, Math.min(d, daysIn(ny, nm)));
}

/** The first date of the rule that is later than `after`. */
export function nextAfter(start: string, every: Every, after: string): string {
  const [ys, ms, ds] = parts(start);
  const [ya, ma, da] = parts(after);
  // A guess just below the answer, then step forward: keeps long-running rules cheap.
  let k =
    every === 'week'
      ? Math.floor((Date.UTC(ya, ma - 1, da) - Date.UTC(ys, ms - 1, ds)) / (7 * 86_400_000))
      : Math.floor(((ya - ys) * 12 + (ma - ms)) / (every === 'year' ? 12 : 1));
  k = Math.max(0, k - 1);
  while (occurrence(start, every, k) <= after) k++;
  return occurrence(start, every, k);
}

/** Dates due from `nextOn` up to and including `today` (at most `cap`), and the rule's new next date. */
export function dueDates(start: string, nextOn: string, every: Every, today: string, cap = 60): { dates: string[]; next: string } {
  const dates: string[] = [];
  let next = nextOn;
  while (next <= today && dates.length < cap) {
    dates.push(next);
    next = nextAfter(start, every, next);
  }
  return { dates, next };
}
