import { afterEach, expect, test, vi } from 'vitest';
import { getProposalDetail } from '@/services/requests/getProposalDetail';
import { detailFromEnvelope, publicAmount } from '@/lib/proposalDetail';

afterEach(() => vi.unstubAllGlobals());
const document = {
  attributes: {
    bd_proposal_detail: {
      data: { attributes: { proposal_name: 'Budget for libraries' } },
    },
  },
};
test('loads a public document without forwarding visitor credentials', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValue(
      new Response(JSON.stringify({ data: document, privateToken: 'secret' })),
    );
  vi.stubGlobal('fetch', fetcher);
  const result = await getProposalDetail('20');
  expect(result.status).toBe('found');
  expect(JSON.stringify(result)).not.toContain('privateToken');
  expect(fetcher.mock.calls[0][1]).toMatchObject({
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
  });
});
test('distinguishes confirmed absence from unavailable or malformed data', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response('{}', { status: 404 })),
  );
  expect((await getProposalDetail('20')).status).toBe('not-found');
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(new Response('{}', { status: 503 })),
  );
  expect((await getProposalDetail('20')).status).toBe('failed');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}')));
  expect((await getProposalDetail('record')).status).toBe('failed');
});
test('keeps an existing curated identity when its external text fails', async () => {
  const record = {
    id: 'record',
    title: 'Known proposal',
    kind: 'proposal',
    group: { slug: 'group', name: 'Group', mechanism: { kind: 'drep-poll' } },
    cycle: { slug: 'round', label: 'Round', state: 'closed' },
    requested: { availability: 'not published', reason: 'Missing' },
    sources: [],
  };
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ record }))),
  );
  expect(await getProposalDetail('20')).toMatchObject({
    status: 'found',
    value: { record: { title: 'Known proposal' }, sourceFailed: true },
  });
});
test('does not turn a failed membership lookup into a false 404', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 404 }))
      .mockResolvedValueOnce(new Response('{}', { status: 503 })),
  );
  expect((await getProposalDetail('20')).status).toBe('failed');
});
test('does not invent membership or monetary zeroes for source-only documents', () => {
  expect(detailFromEnvelope({ data: document })?.record).toBeNull();
  for (const value of [
    null,
    '',
    '  ',
    'NaN',
    '-1',
    Infinity,
    true,
    '0x10',
    '1e1000',
  ])
    expect(publicAmount(value)).toBeUndefined();
  expect(publicAmount('0')).toBe(0);
});

test('GovTool budget discussions use the configured network and exact proposal, not the discussion list', async () => {
  const { budgetProposalHandoff } = await import('@/lib/proposalDetailHandoff');
  expect(budgetProposalHandoff('20', { network: 'preview' }).href).toBe(
    'https://preview.gov.tools/budget_discussion/20',
  );
  expect(budgetProposalHandoff('20', { network: 'mainnet' }).href).toBe(
    'https://gov.tools/budget_discussion/20',
  );
});

test('only action presence crosses the frame boundary, not unrelated source fields', async () => {
  const { envelope } = await import('@/dev/fixtures/proposalDetail');
  const result = detailFromEnvelope({
    ...envelope,
    record: {
      ...envelope.record,
      action: { privateField: 'do-not-serialize' },
    },
  });
  expect(result?.record?.action).toBe(true);
  expect(JSON.stringify(result)).not.toContain('privateField');
});
