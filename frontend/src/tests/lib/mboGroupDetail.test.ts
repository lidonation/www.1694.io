import { afterEach, describe, expect, test, vi } from 'vitest';
import { mboDetailFixture } from '../../../scripts/mbo-detail-fixture.mjs';
import { mboGroupDetailSchema } from '@/lib/mboGroupDetail';
import { getMboGroupDetail } from '@/services/requests/getMboGroupDetail';
import { ownWorkRecord } from '../components/mboDetailFixtures';

vi.mock('@/constants/urls', async (original) => ({
  ...(await original<typeof import('@/constants/urls')>()),
  urls: { baseServerUrl: 'https://api.test/' },
}));

const fetchMock = vi.fn();
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});
const answer = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });

describe('group detail contract (#527 response)', () => {
  test('accepts every catalogue identity, in both identity forms', () => {
    for (const slug of [
      'intersect',
      'amaru',
      'pragma',
      'cardano-builder-dao',
      'alphagrowth',
    ])
      expect(
        mboGroupDetailSchema.safeParse(mboDetailFixture(slug)).success,
      ).toBe(true);
    const linked = mboDetailFixture('amaru');
    const parsed = mboGroupDetailSchema.parse({
      ...linked,
      identity: {
        variant: 'entity-linked',
        slug: 'amaru',
        name: 'Amaru',
        kind: 'Group',
        kindLabel: 'Open-source project',
        identitySource: linked.identity.identitySource,
        entity: {
          id: '7',
          slug: 'amaru',
          href: '/cardano-treasury-funded-entities/amaru',
        },
      },
    });
    // The entity-linked form carries no biography, logo or website.
    expect(parsed.identity).not.toHaveProperty('description');
    expect(parsed.identity).not.toHaveProperty('logo');
  });

  test('rejects records that disagree with their status and unsafe link targets', () => {
    const base = mboDetailFixture('amaru');
    const ownWork = (status: string, records: unknown[]) =>
      mboGroupDetailSchema.safeParse({
        ...base,
        ownWork: { ...base.ownWork, status, records },
      }).success;
    expect(ownWork('records', [ownWorkRecord])).toBe(true);
    expect(ownWork('records', [])).toBe(false);
    expect(ownWork('no-verified-records', [ownWorkRecord])).toBe(false);
    for (const recordHref of [
      '//evil.test/x',
      'https://evil.test/',
      '/elsewhere/1',
      '/cardano-governance-proposals/../entities',
    ])
      expect(ownWork('records', [{ ...ownWorkRecord, recordHref }])).toBe(
        false,
      );
    expect(
      mboGroupDetailSchema.safeParse({
        ...base,
        identity: {
          ...base.identity,
          officialSite: { url: 'javascript:alert(1)', host: 'x' },
        },
      }).success,
    ).toBe(false);
  });
});

describe('getMboGroupDetail', () => {
  test('keeps not-found, failure and a found group apart', async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValueOnce(answer(200, mboDetailFixture('pragma')));
    const found = await getMboGroupDetail('pragma');
    expect(found.status).toBe('ok');
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      'https://api.test/funding-groups/pragma',
    );
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      credentials: 'omit',
      redirect: 'error',
    });
    fetchMock.mockResolvedValueOnce(answer(404, { code: 'unknown_group' }));
    expect(await getMboGroupDetail('missing')).toEqual({
      status: 'not-found',
    });
    fetchMock.mockResolvedValueOnce(answer(503));
    expect(await getMboGroupDetail('pragma')).toEqual({ status: 'failed' });
    fetchMock.mockResolvedValueOnce(answer(200, { identity: {} }));
    expect(await getMboGroupDetail('pragma')).toEqual({ status: 'failed' });
    // An answer for another group is never shown under this address.
    fetchMock.mockResolvedValueOnce(answer(200, mboDetailFixture('amaru')));
    expect(await getMboGroupDetail('pragma')).toEqual({ status: 'failed' });
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    expect(await getMboGroupDetail('pragma')).toEqual({ status: 'failed' });
  });

  test('never requests an invalid slug', async () => {
    vi.stubGlobal('fetch', fetchMock);
    expect(await getMboGroupDetail('../entities')).toEqual({
      status: 'not-found',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
