/**
 * Reads a typed number in the forms people use here: "20,5" and "20.50" are decimals,
 * "45.000", "45,000" and "1 250 000" are thousands. Empty → null, unreadable → NaN.
 */
export function parseNumberInput(input: string): number | null {
  const s = input.trim().replace(/[\s\u00a0\u202f']/g, '');
  if (!s) return null;
  if (!/^-?[\d.,]+$/.test(s)) return NaN;
  const seps = [...s.matchAll(/[.,]/g)].map((m) => m.index!);
  if (!seps.length) return Number(s);
  const last = seps[seps.length - 1];
  const tail = s.length - last - 1;
  const lastIsDecimal = tail !== 3 || (seps.length > 1 && s[seps[0]] !== s[last]);
  const intPart = lastIsDecimal ? s.slice(0, last) : s;
  const decPart = lastIsDecimal ? s.slice(last + 1) : '';
  const groups = intPart.split(/[.,]/);
  if (groups.length > 1 && groups.slice(1).some((g) => g.length !== 3)) return NaN;
  if (lastIsDecimal && (tail < 1 || tail > 2)) return NaN;
  return Number(groups.join('') + (decPart ? '.' + decPart : ''));
}
