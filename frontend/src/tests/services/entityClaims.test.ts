import { afterEach, expect, test, vi } from 'vitest';
import {
  issueClaimCode,
  confirmClaim,
  readClaim,
  ClaimRequestError,
} from '@/services/requests/entityClaims';
const fetcher = vi.fn();
const id = '12345678-1234-4234-8234-123456789abc';
afterEach(() => {
  vi.unstubAllGlobals();
  fetcher.mockReset();
});
test('private requests are credentialed and never cache; malformed responses fail closed', async () => {
  vi.stubGlobal('fetch', fetcher);
  fetcher.mockResolvedValue(
    new Response(JSON.stringify({ code: 'invented', expiresAt: 'bad' }), {
      status: 200,
    }),
  );
  await expect(issueClaimCode('kijani-labs')).rejects.toThrow();
  expect(fetcher.mock.calls[0][1]).toMatchObject({
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    redirect: 'error',
  });
});
test('confirmation is token-only and rate limit failures retain their status', async () => {
  vi.stubGlobal('fetch', fetcher);
  fetcher.mockResolvedValue(
    new Response(JSON.stringify({ confirmed: true }), { status: 200 }),
  );
  await expect(confirmClaim(id, 'a'.repeat(64))).resolves.toEqual({
    confirmed: true,
  });
  expect(fetcher.mock.calls[0][1]).toMatchObject({
    credentials: 'omit',
    cache: 'no-store',
    body: JSON.stringify({ token: 'a'.repeat(64) }),
  });
  fetcher.mockResolvedValue(new Response('{}', { status: 429 }));
  await expect(readClaim(id)).rejects.toMatchObject({ status: 429 });
});
test('unsafe paths and invalid confirmation tokens never reach fetch', async () => {
  vi.stubGlobal('fetch', fetcher);
  expect(() => issueClaimCode('../other')).toThrow();
  expect(() => confirmClaim(id, 'invalid')).toThrow();
  expect(fetcher).not.toHaveBeenCalled();
  expect(new ClaimRequestError(403).message).not.toContain(id);
});
