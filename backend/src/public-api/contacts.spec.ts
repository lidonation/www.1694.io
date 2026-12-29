import { describe, expect, it } from 'vitest';
import {
  REMOVED_EMAIL,
  REMOVED_PAYMENT_ADDRESS,
  withoutContacts,
} from './contacts';

describe('withoutContacts', () => {
  it.each([
    'jane.doe+cardano@mail.example.org',
    'JANE@EXAMPLE.ORG',
    'mailto:jane@example.org',
  ])('removes the email address in %s', (text) => {
    expect(withoutContacts({ a: [`Ask ${text}, please`] }).a[0]).toMatch(
      /^Ask (mailto:)?\[email address removed\], please$/,
    );
  });

  it.each([
    `addr1${'q'.repeat(98)}`,
    `addr_test1${'v'.repeat(58)}`,
    `Ae2tdPwUPE${'z'.repeat(49)}`,
    `DdzFFzCqrh${'A'.repeat(90)}`,
    `01${'ab'.repeat(56)}`,
    `61${'ab'.repeat(28)}`,
  ])('removes the payment address %s', (address) => {
    expect(withoutContacts(`Pay ${address}.`)).toBe(
      `Pay ${REMOVED_PAYMENT_ADDRESS}.`,
    );
  });

  it.each([
    'https://medium.com/@someone/a-post',
    'Fund it @ 5 ada',
    `${'0'.repeat(64)}#0`,
    'a'.repeat(56),
    'gov_action1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq2803ez',
  ])('leaves %s alone', (text) => {
    expect(withoutContacts(text)).toBe(text);
  });

  it('reads a very long word quickly', () => {
    const word = 'a'.repeat(200_000);
    const start = performance.now();
    expect(withoutContacts(word)).toBe(word);
    expect(performance.now() - start).toBeLessThan(2_000);
  });

  it('keeps everything that is not text', () => {
    const value = { a: 1, b: null as unknown, c: [true, { d: 'x@y.org' }] };
    expect(withoutContacts(value)).toEqual({
      a: 1,
      b: null,
      c: [true, { d: REMOVED_EMAIL }],
    });
  });
});
