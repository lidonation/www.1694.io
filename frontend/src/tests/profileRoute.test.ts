/** @vitest-environment node */
import { bech32 } from 'bech32';
import { afterEach, expect, test, vi } from 'vitest';
import { profileRouteResponse } from '@/lib/profileRoute';
import { profileTabPath, profileTabs } from '@/lib/profileTabs';
const id = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 1)), 200);
afterEach(() => vi.unstubAllGlobals());
test.each([404, 500, 503, 429])(
  'HTTP lookup %i answers 404 or lets the page render',
  async (status) => {
    vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'http://backend.test');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('', { status })),
    );
    const result = await profileRouteResponse(
      new URL(`https://1694.io/en/dreps/${id}`),
    );
    expect(result?.status ?? null).toBe(status === 404 ? 404 : null);
    expect((await result?.text()) ?? '').not.toContain('<script');
  },
);
test.each([{ retired: false }, { retired: true }, { metadata: null }])(
  'existing identity passes regardless of metadata/status: %j',
  async (data) => {
    vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'http://backend.test');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(Response.json({ view: id, ...data })),
    );
    expect(
      await profileRouteResponse(new URL(`https://1694.io/en/dreps/${id}`)),
    ).toBeNull();
  },
);
test('invalid IDs fail without calling upstream', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  expect(
    (await profileRouteResponse(new URL('https://1694.io/en/dreps/not-a-drep')))
      ?.status,
  ).toBe(404);
  expect(fetch).not.toHaveBeenCalled();
});
test.each(['votes', 'notes'])(
  'automatic %s is redirected to Profile',
  async (tab) => {
    const result = await profileRouteResponse(
      new URL(`https://1694.io/en/dreps/drep_always_abstain/${tab}?page=2`),
    );
    expect(result?.status).toBe(307);
    expect(result?.headers.get('Location')).toBe(
      'https://1694.io/en/dreps/drep_always_abstain',
    );
  },
);
test('a timeout lets the page render instead of answering 503', async () => {
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'http://backend.test');
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('timeout')));
  expect(
    await profileRouteResponse(new URL(`https://1694.io/en/dreps/${id}`)),
  ).toBeNull();
});
test.each([
  [
    'CIP-105 drep_script',
    bech32.encode('drep_script', bech32.toWords(Buffer.alloc(28, 2)), 200),
  ],
  [
    'CIP-129 script',
    bech32.encode(
      'drep',
      bech32.toWords(Buffer.from([0x23, ...Buffer.alloc(28, 2)])),
      200,
    ),
  ],
])(
  '%s lookups keep the script credential upstream',
  async (_kind, scriptId) => {
    vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'http://backend.test');
    const expected = bech32.encode(
      'drep_script',
      bech32.toWords(Buffer.alloc(28, 2)),
      200,
    );
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockImplementation(async () => Response.json({ view: expected }));
    vi.stubGlobal('fetch', fetch);
    for (const tab of profileTabs)
      expect(
        await profileRouteResponse(
          new URL(`https://1694.io/en${profileTabPath(scriptId, tab)}`),
        ),
      ).toBeNull();
    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual(
      profileTabs.map(() => `http://backend.test/dreps/${expected}/voter`),
    );
  },
);
test('an indexed key-prefixed view of the same script credential still passes', async () => {
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'http://backend.test');
  const scriptId = bech32.encode(
    'drep_script',
    bech32.toWords(Buffer.alloc(28, 2)),
    200,
  );
  const view = bech32.encode('drep', bech32.toWords(Buffer.alloc(28, 2)), 200);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ view })));
  expect(
    await profileRouteResponse(new URL(`https://1694.io/en/dreps/${scriptId}`)),
  ).toBeNull();
});
test('lookup: false skips the upstream read but keeps offline checks', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  expect(
    await profileRouteResponse(new URL(`https://1694.io/en/dreps/${id}`), {
      lookup: false,
    }),
  ).toBeNull();
  expect(
    (
      await profileRouteResponse(new URL('https://1694.io/en/dreps/nope'), {
        lookup: false,
      })
    )?.status,
  ).toBe(404);
  expect(fetch).not.toHaveBeenCalled();
});

test('note-detail addresses defer invalid/missing author handling to the uniform note boundary', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  for (const author of [id, 'not-a-drep', 'drep_always_abstain'])
    expect(
      await profileRouteResponse(
        new URL(`https://1694.io/en/dreps/${author}/notes/8`),
      ),
    ).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});
