import { afterEach, expect, test, vi } from 'vitest';
import { entityRecordSchema, entityRecordPageSize } from '@/lib/entityRecord';
import { getEntityRecord } from '@/services/requests/getEntityRecord';
import { urls } from '@/constants/urls';

const entry = {
  id: '1',
  recordedAt: '2026-12-02T12:00:00Z',
  change: 'Built from the public record',
  author: 'Public record',
};
const page = {
  data: [entry],
  totalItems: 1,
  totalPages: 1,
  currentPage: 1,
  itemsPerPage: 24,
};
afterEach(() => vi.unstubAllGlobals());

test('allowlists public fields, restricts By to three labels, preserves a published reason as written', () => {
  const parsed = entityRecordSchema.parse({
    ...page,
    data: [
      {
        ...entry,
        author: 'stake1-private',
        reason: '  Kwa sababu <script>  ',
        email: 'secret@example.com',
      },
    ],
  });
  expect(parsed.data[0]).toEqual({
    ...entry,
    author: 'Public record',
    reason: '  Kwa sababu <script>  ',
  });
  for (const author of ['The entity', 'Lido Nation', 'Public record'])
    expect(
      entityRecordSchema.parse({ ...page, data: [{ ...entry, author }] })
        .data[0].author,
    ).toBe(author);
});
test('reads every wallet-link change, with the reason a link ending carries (#516)', () => {
  const data = [
    'Wallet linked by signed message',
    'Wallet linked by signed message, signed offline',
    'Wallet link withdrawn',
    'Wallet link revoked',
  ].map((change, i) => ({
    ...entry,
    id: String(i + 1),
    change,
    author: i === 3 ? 'Lido Nation' : 'The entity',
    ...(i > 1 ? { reason: 'We moved the deposit address' } : {}),
  }));
  const parsed = entityRecordSchema.parse({
    ...page,
    data,
    totalItems: 4,
  });
  expect(
    parsed.data.map((row) =>
      'change' in row ? [row.change, row.reason] : [row.key, row.params],
    ),
  ).toEqual([
    ['Wallet linked by signed message', undefined],
    ['Wallet linked by signed message, signed offline', undefined],
    ['Wallet link withdrawn', 'We moved the deposit address'],
    ['Wallet link revoked', 'We moved the deposit address'],
  ]);
});
test("reads a link made by a script address's own transaction (#520)", () => {
  const parsed = entityRecordSchema.parse({
    ...page,
    data: [
      {
        ...entry,
        change: 'Wallet linked by transaction',
        author: 'The entity',
      },
    ],
    totalItems: 1,
  });
  expect(parsed.data[0]).toMatchObject({
    change: 'Wallet linked by transaction',
  });
});
test('malformed dates, changes and inconsistent paging fail closed, not empty', () => {
  for (const data of [
    [{ ...entry, recordedAt: 'not a date' }],
    [{ ...entry, change: 'claimant@example.com approved' }],
  ])
    expect(entityRecordSchema.safeParse({ ...page, data }).success).toBe(false);
  expect(
    entityRecordSchema.safeParse({ ...page, totalItems: -1 }).success,
  ).toBe(false);
  expect(entityRecordSchema.safeParse({ ...page, totalPages: 0 }).success).toBe(
    false,
  );
});
test('a page that disappeared is a failed read, not an empty state without navigation', () => {
  expect(
    entityRecordSchema.safeParse({ ...page, data: [], currentPage: 2 }).success,
  ).toBe(false);
});

test('anonymous bounded page read and failures; no credentials or aliases are followed', async () => {
  const fetcher = vi.fn(async () => new Response(JSON.stringify(page)));
  vi.stubGlobal('fetch', fetcher);
  expect(await getEntityRecord('kijani-labs', 1)).toEqual(page);
  const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect(String(url)).toBe(
    `${urls.baseServerUrl.replace(/\/$/, '')}/entities/kijani-labs/record?page=1&pageSize=${entityRecordPageSize}`,
  );
  expect(init).toMatchObject({
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
  });
  expect(init.signal).toBeInstanceOf(AbortSignal);
  for (const status of [404, 503]) {
    fetcher.mockImplementation(async () => new Response('{}', { status }));
    await expect(getEntityRecord('kijani-labs', 1)).rejects.toThrow();
  }
  fetcher.mockImplementation(
    async () =>
      new Response(JSON.stringify({ slug: 'elsewhere', redirected: true })),
  );
  await expect(getEntityRecord('kijani-labs', 1)).rejects.toThrow();
  fetcher.mockClear();
  for (const p of [0, -1, 1.5, Number.MAX_SAFE_INTEGER])
    await expect(getEntityRecord('kijani-labs', p)).rejects.toThrow();
  await expect(getEntityRecord('../private', 1)).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
});
