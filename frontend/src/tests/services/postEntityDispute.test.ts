import { afterEach, expect, test, vi } from 'vitest';
import { postEntityDispute } from '@/services/requests/postEntityDispute';
import {
  entityDisputeSchema,
  disputeSubjects,
  disputeSubject,
} from '@/lib/entityDispute';

const input = {
  subject: 'wrong_detail' as const,
  text: 'Check the public record.\nHere is the source.',
  email: 'person@example.org',
};
const reference = 'dsp_12345678-1234-1234-1234-123456789abc';
afterEach(() => vi.unstubAllGlobals());

test('all five subjects and plain markup are allowed; identity and state are stripped', () => {
  for (const subject of disputeSubjects)
    expect(
      entityDisputeSchema.parse({
        ...input,
        subject,
        account: 'untrusted',
        state: 'closed',
      }),
    ).toEqual({ ...input, subject });
  expect(
    entityDisputeSchema.parse({
      ...input,
      text: '<script>literal text</script>',
    }).text,
  ).toContain('<script>');
  expect(disputeSubject('other')).toBe('other');
  expect(disputeSubject(['other'])).toBeUndefined();
  expect(disputeSubject('unknown')).toBeUndefined();
});
test.each([
  { subject: 'unknown' },
  { text: '' },
  { text: ' \n ' },
  { text: 'a'.repeat(10001) },
  { text: '\u0000' },
  { text: '\ud800' },
  { email: 'not-an-email' },
  { email: 'a'.repeat(255) },
])('rejects invalid input %# before sending', async (change) => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  expect(
    await postEntityDispute('kijani-labs', {
      ...input,
      ...change,
    } as typeof input),
  ).toEqual({ status: 'failed' });
  expect(fetcher).not.toHaveBeenCalled();
});
test('anonymous-compatible POST only sends validated fields and accepts only a real receipt', async () => {
  const fetcher = vi.fn(
    async () => new Response(JSON.stringify({ reference }), { status: 201 }),
  );
  vi.stubGlobal('fetch', fetcher);
  expect(
    await postEntityDispute('kijani-labs', {
      ...input,
      account: 'untrusted',
    } as typeof input),
  ).toEqual({ status: 'sent', reference });
  const [url, options] = fetcher.mock.calls[0] as unknown as [
    string,
    RequestInit,
  ];
  expect(url).toMatch(/entities\/kijani-labs\/disputes$/);
  expect(options).toMatchObject({
    method: 'POST',
    credentials: 'include',
    cache: 'no-store',
    redirect: 'error',
  });
  expect(JSON.parse(String(options.body))).toEqual(input);
  expect(options.headers).toEqual({
    Accept: 'application/json',
    'Content-Type': 'application/json',
  });
});
test.each([
  [
    429,
    { retryAfterSeconds: 37 },
    {},
    { status: 'rate-limited', retryAfterSeconds: 37 },
  ],
  [
    429,
    {},
    { 'Retry-After': '42' },
    { status: 'rate-limited', retryAfterSeconds: 42 },
  ],
  [429, {}, {}, { status: 'rate-limited', retryAfterSeconds: null }],
  [
    429,
    { retryAfterSeconds: -1 },
    { 'Retry-After': 'bogus' },
    { status: 'rate-limited', retryAfterSeconds: null },
  ],
  [400, {}, {}, { status: 'failed' }],
  [401, {}, {}, { status: 'failed' }],
  [503, {}, {}, { status: 'failed' }],
  [201, { reference: 'not a reference' }, {}, { status: 'failed' }],
  [200, { reference }, {}, { status: 'failed' }],
])(
  'handles HTTP %i with body %j without retry',
  async (status, body, headers, expected) => {
    const fetcher = vi.fn(
      async () =>
        new Response(JSON.stringify(body), {
          status: Number(status),
          headers: headers as HeadersInit,
        }),
    );
    vi.stubGlobal('fetch', fetcher);
    expect(await postEntityDispute('kijani-labs', input)).toEqual(expected);
    expect(fetcher).toHaveBeenCalledOnce();
  },
);
test('network errors and unsafe slugs fail without leaking data in a URL', async () => {
  const fetcher = vi.fn(async () => {
    throw new Error('offline');
  });
  vi.stubGlobal('fetch', fetcher);
  expect(await postEntityDispute('../other', input)).toEqual({
    status: 'failed',
  });
  expect(fetcher).not.toHaveBeenCalled();
  expect(await postEntityDispute('kijani-labs', input)).toEqual({
    status: 'failed',
  });
});
