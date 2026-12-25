import { describe, expect, it } from 'vitest';
import { verifyInitData } from '../../src/worker/telegram/init-data';
import { signInitData } from '../helpers/telegram';

const now = 1_766_000_000;

describe('verifyInitData', () => {
  it('accepts correctly signed data and returns the user id and first name', async () => {
    expect(await verifyInitData(signInitData('123:abc', 42, now - 60), '123:abc', now)).toEqual({ userId: 42, firstName: 'Owner' });
  });
  it('rejects a tampered field', async () => {
    const data = signInitData('123:abc', 42, now - 60).replace('Owner', 'Other');
    expect(await verifyInitData(data, '123:abc', now)).toBeNull();
  });
  it('rejects data signed with another token', async () => {
    expect(await verifyInitData(signInitData('999:zzz', 42, now - 60), '123:abc', now)).toBeNull();
  });
  it('rejects data older than 24 hours', async () => {
    expect(await verifyInitData(signInitData('123:abc', 42, now - 2 * 86400), '123:abc', now)).toBeNull();
  });
  it('rejects garbage', async () => {
    expect(await verifyInitData('hello', '123:abc', now)).toBeNull();
  });
});
