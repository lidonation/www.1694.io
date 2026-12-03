import { afterEach, expect, test, vi } from 'vitest';
import {
  getGovernanceAction,
  getGovernanceActions,
  getGovernanceActionVotes,
} from '@/services/requests/governanceActions';
import {
  parseActionListParams,
  parseActionVotesParams,
} from '@/lib/governanceActionParams';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
const id = () => canonicalGovernanceActionId('ab'.repeat(32))!;
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
const record = () => ({
  id: id(),
  title: '<title>',
  type: 'info',
  votes: { votingBodies: ['drep', 'spo', 'committee'], bootstrapPhase: false },
});
function stub(data: unknown, status = 200) {
  const fetchMock = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify(data), { status }));
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'http://fixture.test/api');
  return fetchMock;
}
test('reads and validates canonical record frame facts anonymously without caching/redirects', async () => {
  const fetchMock = stub({ ...record(), privateField: 'discard' });
  expect(await getGovernanceAction(id())).toEqual({
    kind: 'ok',
    data: record(),
  });
  const [url, options] = fetchMock.mock.calls[0];
  expect(url.toString()).toBe(
    `http://fixture.test/api/governance-actions/${id()}`,
  );
  expect(options).toMatchObject({
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    headers: { Accept: 'application/json' },
  });
  expect(options.signal).toBeInstanceOf(AbortSignal);
});
test('preserves not-found versus service, bad response and wrong-record failures', async () => {
  for (const status of [404, 400, 500, 503]) {
    stub({}, status);
    expect((await getGovernanceAction(id())).kind).toBe(
      status === 404 ? 'not-found' : 'unavailable',
    );
  }
  for (const data of [
    {},
    { ...record(), id: canonicalGovernanceActionId('cd'.repeat(32)) },
    {
      ...record(),
      votes: { votingBodies: ['unknown'], bootstrapPhase: false },
    },
    { ...record(), votes: { votingBodies: ['drep'] } },
  ]) {
    stub(data);
    expect((await getGovernanceAction(id())).kind).toBe('unavailable');
  }
  stub({});
  vi.mocked(fetch).mockRejectedValue(new Error('offline'));
  expect((await getGovernanceAction(id())).kind).toBe('unavailable');
});
test('calls list and votes APIs with shared state and bounded page size, validates the responses', async () => {
  const list = {
    data: [],
    totalItems: 0,
    currentPage: 2,
    itemsPerPage: 10,
    totalPages: 0,
    updatedAt: null,
    epoch: null,
    chainEpoch: null,
    stale: null,
  };
  const fetchMock = stub(list);
  expect(
    await getGovernanceActions(
      parseActionListParams({ q: 'Ada & +', type: 'info', page: '2' }).state,
    ),
  ).toEqual({ kind: 'ok', data: list });
  const url = fetchMock.mock.calls[0][0] as URL;
  expect(url.pathname).toBe('/api/governance-actions');
  expect(url.searchParams.get('q')).toBe('Ada & +');
  expect(url.searchParams.get('pageSize')).toBe('10');
  const zero = { yes: 0, no: 0, abstain: 0, didNotVote: 0 };
  const votes = {
    id: id(),
    canonicalId: id(),
    items: [],
    meta: { totalItems: 0, currentPage: 1, itemsPerPage: 10, totalPages: 0 },
    counts: { dreps: zero, pools: zero, committee: null },
    committeeState: 'unavailable',
  };
  const votesFetch = stub(votes);
  const signal = new AbortController().signal;
  expect(
    await getGovernanceActionVotes(
      id(),
      parseActionVotesParams({ body: 'pools', vote: 'yes' }).state,
      { signal },
    ),
  ).toEqual({ kind: 'ok', data: votes });
  const [voteUrl, options] = votesFetch.mock.calls[0];
  expect(voteUrl.pathname).toBe(`/api/proposals/${id()}/votes`);
  expect(voteUrl.searchParams.get('body')).toBe('pools');
  expect(voteUrl.searchParams.get('vote')).toBe('yes');
  expect(voteUrl.searchParams.get('pageSize')).toBe('10');
  expect(options.signal.aborted).toBe(false);
  const wide = stub(votes);
  await getGovernanceActionVotes(id(), parseActionVotesParams({}).state, {
    pageSize: 100,
  });
  const wideUrl = wide.mock.calls[0][0] as URL;
  expect(wideUrl.searchParams.get('body')).toBe('dreps');
  expect(wideUrl.searchParams.get('pageSize')).toBe('100');
  stub({ data: [] });
  expect(
    (await getGovernanceActions(parseActionListParams({}).state)).kind,
  ).toBe('unavailable');
});
