import { afterEach, expect, test, vi } from 'vitest';
import { getGovernanceActionDetail } from '@/services/requests/governanceActions';
import fixture from '../../../cypress/fixtures/governance-action-route.json';
import { governanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
function stub(data: unknown, status = 200) {
  vi.stubEnv('NEXT_PUBLIC_BASE_URL_API', 'https://fixture.test/api');
  const fetcher = vi
    .fn()
    .mockResolvedValue(new Response(JSON.stringify(data), { status }));
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}
test('validates detail data anonymously in one uncached read', async () => {
  const fetcher = stub({ ...fixture.record, secret: 'discard' });
  expect(await getGovernanceActionDetail(fixture.record.id)).toEqual({
    kind: 'ok',
    data: governanceActionDetailRecord.parse(fixture.record),
  });
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0][1]).toMatchObject({
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
  });
});
test('accepts a usable action record when its tally is unavailable', async () => {
  stub({
    ...fixture.record,
    votes: {
      tallyState: 'unavailable',
      tallies: [],
      votingBodies: [],
      cast: [],
      evaluationEpoch: null,
      bootstrapPhase: null,
      securityRelevant: null,
    },
  });
  expect(await getGovernanceActionDetail(fixture.record.id)).toMatchObject({
    kind: 'ok',
    data: {
      id: fixture.record.id,
      title: fixture.record.title,
      votes: { tallyState: 'unavailable' },
    },
  });
});

test('distinguishes not-found, offline and malformed records', async () => {
  stub({}, 404);
  expect(await getGovernanceActionDetail(fixture.record.id)).toEqual({
    kind: 'not-found',
  });
  for (const payload of [
    { ...fixture.record, status: 'unknown' },
    { ...fixture.record, lifecycle: {} },
    { ...fixture.record, submissionDate: 'bad' },
    {
      ...fixture.record,
      votes: {
        ...fixture.record.votes,
        cast: [{ body: 'drep', yes: -1, no: 0, abstain: 0, didNotVote: null }],
      },
    },
    { ...fixture.record, id: fixture.unknownId },
  ]) {
    stub(payload);
    expect(await getGovernanceActionDetail(fixture.record.id)).toEqual({
      kind: 'unavailable',
    });
  }
  stub({}, 503);
  expect(await getGovernanceActionDetail(fixture.record.id)).toEqual({
    kind: 'unavailable',
  });
  const fetcher = stub({});
  expect(await getGovernanceActionDetail('bad')).toEqual({ kind: 'not-found' });
  expect(fetcher).not.toHaveBeenCalled();
});
