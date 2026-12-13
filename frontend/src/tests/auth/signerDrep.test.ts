import { beforeEach, expect, test, vi } from 'vitest';
import { bech32 } from 'bech32';
import { findSignerDrep } from '@/auth/signerDrep';
import { drepKeyHash, drepKeyHashToBech32 } from '@/lib/cardano/address';

const api = vi.hoisted(() => ({ claims: vi.fn(), registration: vi.fn() }));
vi.mock('@/services/requests/getSessionClaimedProfiles', () => ({
  getSessionClaimedProfiles: api.claims,
}));
vi.mock('@/services/requests/getDRepRegStatus', () => ({
  getDRepRegStatus: api.registration,
}));
const hash = 'aa'.repeat(28);
const id = drepKeyHashToBech32(hash);
const encoded = (hex: string, prefix = 'drep') =>
  bech32.encode(prefix, bech32.toWords(Buffer.from(hex, 'hex')));
const claim = (claimedDRepBech32: string) => ({
  claimedDRepBech32,
  voterStakeKey: 'owner',
});

beforeEach(() => {
  api.claims.mockReset().mockResolvedValue([claim(id)]);
  api.registration.mockReset().mockResolvedValue({ registered: true });
});

test.each([id, encoded(`22${hash}`)])(
  'shared parser accepts key credential %s',
  (value) => {
    expect(drepKeyHash(value)).toBe(hash);
  },
);

test.each([
  encoded(`23${hash}`),
  encoded(hash, 'drep_script'),
  encoded(`21${hash}`),
  encoded('aa'.repeat(27)),
  encoded('aa'.repeat(29)),
  encoded(hash, 'stake'),
  'not-bech32',
])('shared parser rejects non-key credential %s', (value) => {
  expect(drepKeyHash(value)).toBeUndefined();
});

test('aliases of the same key are one candidate with bounded lookups', async () => {
  api.claims.mockResolvedValue([claim(id), claim(encoded(`22${hash}`))]);
  expect(await findSignerDrep('owner')).toMatchObject({
    isDRep: true,
    dRepKeyHash: hash,
    dRepIdBech32: id,
  });
  expect(api.claims).toHaveBeenCalledWith(2000);
  expect(api.registration).toHaveBeenCalledExactlyOnceWith(id, 2000);
});

test.each([encoded(`23${hash}`), encoded(hash, 'drep_script'), 'invalid'])(
  'does not discover an invalid or script claim %s',
  async (value) => {
    api.claims.mockResolvedValue([claim(value)]);
    expect(await findSignerDrep('owner')).toBeUndefined();
    expect(api.registration).not.toHaveBeenCalled();
  },
);

test('retired registration is never a candidate even if registered is true', async () => {
  api.registration.mockResolvedValue({ registered: true, retired: true });
  expect(await findSignerDrep('owner')).toBeUndefined();
});

test('profile lookup failure leaves discovery optional', async () => {
  api.claims.mockRejectedValue(new Error('timeout'));
  expect(await findSignerDrep('owner')).toBeUndefined();
  expect(api.registration).not.toHaveBeenCalled();
});
