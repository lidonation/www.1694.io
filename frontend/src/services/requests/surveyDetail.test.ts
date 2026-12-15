import { afterEach, expect, test, vi } from 'vitest';
import { readSurvey, surveyDetail, surveyReference } from './surveyDetail';

const hash = 'a'.repeat(64);
const fixture = {
  epoch: 613,
  data: {
    tx_hash: hash,
    survey_index: 0,
    spec_version: 5,
    valid: true,
    status: 'open',
    eligible_roles: [3],
    end_epoch: 614,
    closes_at: null,
    submission_mode: 0,
    content_anchor: { url: 'https://presentation.example', hash },
    cancellation: null,
    owner: null,
    source: 'cip179',
    linked_actions: [],
    questions: [
      {
        question_index: 0,
        type_tag: 1,
        required: true,
        options: null,
        option_count: 2,
      },
    ],
  },
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function mockRead(...responses: Response[]) {
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'https://api.example/api');
  const fetch = vi.fn();
  for (const response of responses) fetch.mockResolvedValueOnce(response);
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

test('canonicalizes only valid ledger references', async () => {
  const fetch = mockRead();
  expect(surveyReference(hash.toUpperCase(), '00000')).toBe(`${hash}/0`);
  expect(surveyReference(hash, '65536')).toBeNull();
  await expect(readSurvey(hash, '..')).resolves.toEqual({ kind: 'not-found' });
  expect(fetch).not.toHaveBeenCalled();
});

test('does not use a header or presentation after a 503 or a wrong reference', async () => {
  const fetch = mockRead(
    new Response(null, { status: 503 }),
    Response.json({ ...fixture, data: { ...fixture.data, survey_index: 2 } }),
  );
  for (let i = 0; i < 2; i++)
    await expect(readSurvey(hash, '0')).resolves.toEqual({
      kind: 'unavailable',
    });
  expect(fetch).toHaveBeenCalledTimes(2);
});

test.each([
  [{ status: 'mismatch', document: null }, 'mismatch'],
  [
    {
      status: 'verified',
      document: {
        questions: [{ prompt: 'Wrong option count', options: ['A'] }],
      },
    },
    'unavailable',
  ],
  [
    {
      status: 'verified',
      document: { questions: [{ prompt: 'Question', options: ['A', 'B'] }] },
    },
    'verified',
  ],
])(
  'checks presentation shape and keeps requests on the configured API',
  async (presentation, expected) => {
    const fetch = mockRead(Response.json(fixture), Response.json(presentation));
    await expect(readSurvey(hash, '0')).resolves.toMatchObject({
      kind: 'ok',
      presentation: { status: expected },
    });
    expect(fetch.mock.calls.map(([url]) => url.href)).toEqual([
      `https://api.example/api/surveys/${hash}/0`,
      `https://api.example/api/surveys/${hash}/0/presentation`,
    ]);
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
    });
  },
);

test('unsupported versions never request presentation', async () => {
  const fetch = mockRead(
    Response.json({
      ...fixture,
      data: {
        ...fixture.data,
        spec_version: 6,
        questions: [],
        raw_payload: { payload_cbor: 'deadbeef' },
      },
    }),
  );
  await expect(readSurvey(hash, '0')).resolves.toMatchObject({
    kind: 'ok',
    survey: { raw_payload: { payload_cbor: 'deadbeef' } },
  });
  expect(fetch).toHaveBeenCalledTimes(1);
});

// Keep the runtime contract aligned with the gateway's bounded reveal states.
test.each([
  'waiting',
  'opening',
  'opened',
  'drand_unavailable',
  'unsupported_chain',
  null,
  undefined,
])('accepts supported reveal status %s', (reveal_status) => {
  expect(
    surveyDetail.safeParse({ ...fixture.data, reveal_status }).success,
  ).toBe(true);
});

test('rejects unknown reveal statuses rather than widening the gateway contract', () => {
  expect(
    surveyDetail.safeParse({ ...fixture.data, reveal_status: 'unknown' })
      .success,
  ).toBe(false);
});
