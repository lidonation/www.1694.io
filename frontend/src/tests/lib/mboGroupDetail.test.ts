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

describe('funding process contract', () => {
  const parse = (value: unknown) => mboGroupDetailSchema.safeParse(value);
  test('keeps the four process states and the published selection', () => {
    const intersect = mboGroupDetailSchema.parse(mboDetailFixture('intersect'));
    expect(intersect.process).toMatchObject({
      status: 'published',
      selectedCycle: 'cardano-budget-2026',
      budgetRecords:
        '/cardano-governance-proposals?group=intersect&cycle=cardano-budget-2026',
    });
    expect(
      mboGroupDetailSchema.parse(mboDetailFixture('amaru')).process,
    ).toMatchObject({
      status: 'dates-unconfirmed',
      cycles: [],
      budgetRecords: '/cardano-governance-proposals?group=amaru',
    });
    expect(
      mboGroupDetailSchema.parse(mboDetailFixture('pragma')).process.status,
    ).toBe('no-process');
    const failed = {
      status: 'read-failed',
      message: 'The funding process could not be read.',
      retryable: true,
    };
    expect(
      parse({ ...mboDetailFixture('intersect'), process: failed }).success,
    ).toBe(true);
  });

  test('a handoff to another group, an unpublished cycle or another address fails the read', () => {
    const base = mboDetailFixture('intersect');
    const process = (patch: object) =>
      parse({ ...base, process: { ...base.process, ...patch } }).success;
    expect(process({})).toBe(true);
    expect(
      process({
        budgetRecords:
          '/cardano-governance-proposals?group=amaru&cycle=cardano-budget-2026',
      }),
    ).toBe(false);
    expect(
      process({
        budgetRecords:
          'https://evil.test/?group=intersect&cycle=cardano-budget-2026',
      }),
    ).toBe(false);
    expect(
      process({
        selectedCycle: 'round-1',
        budgetRecords:
          '/cardano-governance-proposals?group=intersect&cycle=round-1',
      }),
    ).toBe(false);
    expect(process({ defaultCycle: 'round-1' })).toBe(false);
    // Dates-unconfirmed never carries a selected cycle.
    expect(process({ status: 'dates-unconfirmed' })).toBe(false);
    expect(
      process({
        participation: { label: 'Apply', url: 'javascript:alert(1)' },
      }),
    ).toBe(false);
  });
});

describe('getMboGroupDetail', () => {
  test('asks the API for a well-formed cycle only', async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockImplementation(async () =>
      answer(200, mboDetailFixture('intersect', '2025-cardano-budget')),
    );
    const found = await getMboGroupDetail('intersect', '2025-cardano-budget');
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      'https://api.test/funding-groups/intersect?cycle=2025-cardano-budget',
    );
    expect(found).toMatchObject({
      status: 'ok',
      detail: { process: { selectedCycle: '2025-cardano-budget' } },
    });
    await getMboGroupDetail('intersect', '../x');
    expect(String(fetchMock.mock.calls[1][0])).toBe(
      'https://api.test/funding-groups/intersect',
    );
  });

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
