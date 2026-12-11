import { afterEach, expect, test, vi } from 'vitest';
import {
  issueClaimCode,
  confirmClaim,
  readClaim,
  stopManaging,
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
test('stopping managing is a credentialed POST that reads back whether the profile has a manager left', async () => {
  vi.stubGlobal('fetch', fetcher);
  fetcher.mockResolvedValue(
    new Response(
      JSON.stringify({ claimId: id, lastManager: true, managers: 0 }),
      { status: 200 },
    ),
  );
  await expect(stopManaging('kijani-labs')).resolves.toEqual({
    claimId: id,
    lastManager: true,
    managers: 0,
  });
  expect(String(fetcher.mock.calls[0][0])).toMatch(
    /\/entities\/kijani-labs\/managers\/me\/leave$/,
  );
  expect(fetcher.mock.calls[0][1]).toMatchObject({
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
  });
  fetcher.mockResolvedValue(new Response('{}', { status: 404 }));
  await expect(stopManaging('kijani-labs')).rejects.toMatchObject({
    status: 404,
  });
  expect(() => stopManaging('../other')).toThrow();
});
