import { describe, expect, it } from 'vitest';
import { groupDigits, money } from '../../src/app/api';

describe('money', () => {
  it('writes so\u2019m with spaces and dollars with a sign', () => {
    expect(money(1450000)).toBe('1\u202f450\u202f000\u00a0so\u2019m');
    expect(money(12.5, 'USD')).toBe('$12.50');
    expect(money(-30000)).toBe('\u221230\u202f000\u00a0so\u2019m');
    expect(money(0)).toBe('0\u00a0so\u2019m');
  });
});

describe('groupDigits', () => {
  it('groups thousands as the user types and keeps up to two decimals', () => {
    expect(groupDigits('1450000')).toBe('1\u202f450\u202f000');
    expect(groupDigits('1 450 000')).toBe('1\u202f450\u202f000');
    expect(groupDigits('12.5')).toBe('12.5');
    expect(groupDigits('12,345')).toBe('12,34');
    expect(groupDigits('00045')).toBe('45');
    expect(groupDigits('abc')).toBe('');
  });
});

describe('plain', () => {
  it('groups the digits of a so\u2019m amount, without the currency', async () => {
    const { plain } = await import('../../src/app/api');
    expect(plain(1450000)).toBe('1\u00a0450\u00a0000');
    expect(plain(-45000.4)).toBe('45\u00a0000');
  });
});
