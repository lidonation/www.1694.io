import { describe, expect, test } from 'vitest';
import { claimInputSchema, claimConfirmationFragment } from '@/lib/entityClaim';
const valid = {
  code: '1694-claim-ABCD-EFGH',
  name: 'Ada',
  role: 'Director',
  email: 'ada@example.org',
  publishedCodeUrl: 'https://example.org/proof',
  note: '',
  authorised: true,
};
describe('claim boundary', () => {
  test('requires organisation domain or an explanation without a domain', () => {
    expect(claimInputSchema('example.org').safeParse(valid).success).toBe(true);
    expect(claimInputSchema('other.org').safeParse(valid).success).toBe(false);
    expect(claimInputSchema(null).safeParse(valid).success).toBe(false);
    expect(
      claimInputSchema(null).safeParse({ ...valid, note: 'Independent group' })
        .success,
    ).toBe(true);
  });
  test.each([
    'http://example.org',
    'https://user:pass@example.org',
    'javascript:alert(1)',
  ])('rejects unsafe evidence %s', (publishedCodeUrl) => {
    expect(
      claimInputSchema('example.org').safeParse({ ...valid, publishedCodeUrl })
        .success,
    ).toBe(false);
  });
  test('malformed email fails without throwing', () => {
    expect(
      claimInputSchema('example.org').safeParse({ ...valid, email: 'invalid' })
        .success,
    ).toBe(false);
  });
  test('requires authority and bounded inputs', () => {
    expect(
      claimInputSchema('example.org').safeParse({ ...valid, authorised: false })
        .success,
    ).toBe(false);
    expect(
      claimInputSchema('example.org').safeParse({
        ...valid,
        name: 'x'.repeat(201),
      }).success,
    ).toBe(false);
  });
  test('only accepts an unambiguous well formed confirmation fragment', () => {
    const id = '12345678-1234-4234-8234-123456789abc',
      token = 'a'.repeat(64);
    expect(claimConfirmationFragment(`#claimId=${id}&token=${token}`)).toEqual({
      id,
      token,
    });
    expect(
      claimConfirmationFragment(`#claimId=${id}&token=${token}&token=${token}`),
    ).toBeNull();
    expect(claimConfirmationFragment('#token=bad')).toBeNull();
  });
});
