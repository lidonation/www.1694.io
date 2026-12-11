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

test('Catalyst Explorer search encodes the proposer as one query value', async () => {
  const { catalystExplorerSearch } =
    await import('@/lib/proposalDetailHandoff');
  const url = new URL(catalystExplorerSearch('Ada & friends?x=1'));
  expect(url.origin + url.pathname).toBe(
    'https://www.lidonation.com/en/catalyst-explorer',
  );
  expect([...url.searchParams]).toEqual([['search', 'Ada & friends?x=1']]);
});

test('source IDs come from the document, else its numeric route, never a record-only detail', async () => {
  const { proposalSourceId } = await import('@/lib/proposalDetail');
  const document = { attributes: {} };
  const detail = (id?: number | string) => ({
    document: id === undefined ? document : { ...document, id },
    record: null,
    sourceFailed: false,
  });
  expect(proposalSourceId(detail(20), 'ignored')).toBe('20');
  expect(proposalSourceId(detail(), '21')).toBe('21');
  expect(proposalSourceId(detail(), 'a'.repeat(64) + '#0')).toBeUndefined();
  expect(proposalSourceId(detail('0'), '21')).toBeUndefined();
  expect(
    proposalSourceId(
      { document: null, record: null, sourceFailed: false },
      '21',
    ),
  ).toBeUndefined();
  expect(proposalSourceId(undefined, '21')).toBeUndefined();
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

test('mandate facts are retained only through their bounded shared contract', async () => {
  const { envelope } = await import('@/dev/fixtures/proposalDetail');
  const { mandate } = await import('../fixtures/mandate');
  const read = (value: unknown) =>
    detailFromEnvelope({
      ...envelope,
      record: { ...envelope.record, mandateAction: value },
    })?.record?.mandateAction;
  expect(read({ ...mandate, privateToken: 'must-not-survive' })).toEqual(
    mandate,
  );
  expect(read(null)).toBeNull();
  expect(read({ availability: 'imported', action: {} })).toEqual({
    availability: 'unreadable',
  });
});

test('the cycle boundary applies the same bounded mandate contract', async () => {
  const { fundingCycleSchema } = await import('@/lib/fundingGroups');
  const { mandate } = await import('../fixtures/mandate');
  const { default: catalogue } =
    await import('../../../../backend/src/funding-groups/data/catalogue.json');
  const base = { group: catalogue.groups[0], cycle: catalogue.cycles[0] };
  const read = (value: unknown) =>
    fundingCycleSchema.safeParse({ ...base, mandateAction: value }).data
      ?.mandateAction;
  expect(read({ ...mandate, privateToken: 'must-not-survive' })).toEqual(
    mandate,
  );
  expect(read(null)).toBeNull();
  expect(read({ availability: 'imported', action: {} })).toEqual({
    availability: 'unreadable',
  });
});

test('#500 preserves explicit proposal attribution and does not infer it from an action', async () => {
  const { envelope } = await import('@/dev/fixtures/proposalDetail');
  const entity = {
    slug: 'example',
    name: 'Example',
    status: 'unclaimed',
    logo: null,
    tie: { basis: 'lido_nation', recordedOn: '2026-12-04' },
  };
  const input = { ...envelope, record: { ...envelope.record, entity } };
  expect(detailFromEnvelope(input)?.record?.entity).toEqual(entity);
  expect(
    detailFromEnvelope({ ...input, record: { ...input.record, entity: null } })
      ?.record?.entity,
  ).toBeNull();
  expect(
    detailFromEnvelope({
      ...input,
      record: {
        ...input.record,
        entity: {
          ...entity,
          tie: { basis: 'wallet_link', recordedOn: '2026-12-04' },
        },
      },
    }),
  ).toBeNull();
});
