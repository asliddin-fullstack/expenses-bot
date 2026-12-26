import { afterEach, describe, expect, it } from 'vitest';
import { dayLabel, money, monthLabel } from '../../src/app/api';
import { DICTS, guessLanguage, setLanguage, T } from '../../src/app/i18n';

afterEach(() => setLanguage('en'));

describe('languages', () => {
  it('has every string in every language, none left empty', () => {
    const keys = Object.keys(DICTS.en).sort();
    for (const d of [DICTS.ru, DICTS.uz]) {
      expect(Object.keys(d).sort()).toEqual(keys);
      for (const v of Object.values(d)) if (typeof v === 'string') expect(v.trim()).not.toBe('');
    }
  });

  it('uses each language\u2019s month grammar', () => {
    setLanguage('ru');
    expect(T.spentIn(11)).toBe('Потрачено в декабре');
    expect(T.lessThan(22, 10, 'x')).toBe('На 22% меньше, чем в ноябре (x)');
    expect(monthLabel('2026-12')).toBe('Декабрь 2026');
    expect(dayLabel('2026-12-16')).toBe('Среда, 16 декабря');
    setLanguage('uz');
    expect(T.spentIn(11)).toBe('Dekabrda sarflandi');
    expect(dayLabel('2026-12-16')).toBe('16-dekabr, chorshanba');
  });

  it('writes the currency the way each language does', () => {
    setLanguage('ru');
    expect(money(1450000)).toBe('1\u202f450\u202f000\u00a0сум');
    setLanguage('uz');
    expect(money(1450000)).toBe('1\u202f450\u202f000\u00a0soʻm');
    expect(money(12.5, 'USD')).toBe('$12.50');
  });

  it('guesses from Telegram\u2019s language code', () => {
    expect(guessLanguage('ru')).toBe('ru');
    expect(guessLanguage('uz')).toBe('uz');
    expect(guessLanguage('en-US')).toBe('en');
    expect(guessLanguage(undefined)).toBe('en');
  });
});

describe('error messages', () => {
  it('explains each kind of failure in the chosen language', async () => {
    const { errorMessage } = await import('../../src/app/api');
    setLanguage('ru');
    expect(errorMessage(409)).toBe(DICTS.ru.errNameTaken);
    expect(errorMessage(429)).toBe(DICTS.ru.errLimit);
    expect(errorMessage(404)).toBe(DICTS.ru.errGone);
    expect(errorMessage(400)).toBe(DICTS.ru.errInvalid);
    expect(errorMessage(503)).toBe(DICTS.ru.somethingWrong(503));
  });
});

describe('deleting an account', () => {
  it('counts entries with the right Russian plural', () => {
    const ru = DICTS.ru.deleteAccountConfirm;
    expect(ru('Карта', 1)).toContain('1 запись ');
    expect(ru('Карта', 3)).toContain('3 записи ');
    expect(ru('Карта', 11)).toContain('11 записей ');
    expect(ru('Карта', 22)).toContain('22 записи ');
    expect(ru('Карта', 0)).toBe('Удалить «Карта»?');
    expect(DICTS.en.deleteAccountConfirm('Card', 1)).toContain('its 1 entry?');
  });
});
