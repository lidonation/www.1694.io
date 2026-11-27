// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest';
import { loadHistoryPage } from '@/lib/cip1694/history.server';
import { GET } from '@/app/api/cip1694/history/route';
import { parseHistoryPage } from '@/lib/cip1694/history';
const empty = { page: 39, pageSize: 20, total: 753, comments: [] };
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
describe('history proxy contract', () => {
  it('loads from the configured backend only and bounds the response', async () => {
    vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'https://backend.test/');
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(JSON.stringify(empty)));
    expect(await loadHistoryPage(39)).toEqual(empty);
    expect(fetcher).toHaveBeenCalledWith(
      'https://backend.test/cip1694/history?page=39',
      expect.anything(),
    );
    expect(parseHistoryPage(empty, 39)).toEqual(empty);
    for (const value of [
      { ...empty, page: 40 },
      { ...empty, pageSize: 100 },
      { ...empty, total: 750 },
    ])
      expect(() => parseHistoryPage(value, 39)).toThrow();
  });
  it('rejects invalid page inputs before a network request and reports backend failures', async () => {
    vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'https://backend.test');
    const fetcher = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('', { status: 503 }));
    for (const query of [
      '0',
      '-1',
      '1.2',
      'NaN',
      '9007199254740992',
      '1&page=2',
    ])
      expect(
        (
          await GET(
            new Request(`https://site.test/api/cip1694/history?page=${query}`),
          )
        ).status,
      ).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
    expect(
      (await GET(new Request('https://site.test/api/cip1694/history?page=2')))
        .status,
    ).toBe(502);
    fetcher.mockResolvedValue(new Response(JSON.stringify(empty)));
    const response = await GET(
      new Request('https://site.test/api/cip1694/history?page=39'),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(empty);
  });
  it('fails closed when the backend is unconfigured or sends malformed data', async () => {
    vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', '');
    await expect(loadHistoryPage()).rejects.toThrow('not configured');
    vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'https://backend.test');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ...empty, comments: [{}] })),
    );
    await expect(loadHistoryPage(39)).rejects.toThrow();
  });
});
