import { afterEach, describe, expect, test, vi } from 'vitest';
import kijani from '../../../cypress/fixtures/entity-profile.json';
import {
  entityLogoUrl,
  entityProfileFromBody,
  entityStatus,
  isGroupEntity,
  type EntityProfile,
} from '@/lib/entityProfile';
import {
  getEntityList,
  getEntityProfile,
  getEntitySlugs,
} from '@/services/requests/getEntityProfile';

const fetchMock = vi.fn();
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});
const answer = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });

describe('entity profile contract', () => {
  test('reads a profile, a retired alias and anything else as failed', () => {
    const found = entityProfileFromBody(kijani);
    expect(found.status).toBe('found');
    expect(
      entityProfileFromBody({ slug: 'kijani-labs', redirected: true }),
    ).toEqual({ status: 'moved', slug: 'kijani-labs' });
    expect(entityProfileFromBody({ slug: '../x', redirected: true })).toEqual({
      status: 'failed',
    });
    expect(
      entityProfileFromBody({
        ...kijani,
        funds: { ...kijani.funds, awarded: { kind: 'amount', amount: '-1' } },
      }),
    ).toEqual({ status: 'failed' });
    expect(
      entityProfileFromBody({
        ...kijani,
        funds: {
          ...kijani.funds,
          awarded: {
            kind: 'amount',
            amount: '1',
            source: { kind: 'reported', reports: [], readAt: '2026-12-02' },
          },
        },
      }),
    ).toEqual({ status: 'failed' });
  });

  test('derives the status, the group-entity case and a permitted logo', () => {
    const profile = kijani as EntityProfile;
    expect(entityStatus(profile)).toBe('unclaimed');
    expect(
      entityStatus({
        ...profile,
        identity: {
          ...profile.identity,
          status: {
            ...profile.identity.status,
            value: 'claimed_wallet_linked',
          },
        },
      }),
    ).toBe('wallet-linked');
    expect(isGroupEntity(profile)).toBe(false);
    const { proposals: _p, funds: _f, ...group } = profile;
    expect(isGroupEntity(group)).toBe(true);
    expect(entityLogoUrl(profile)).toBeNull();
    const logo = {
      light: '/images/funding-groups/intersect.svg',
      dark: '/images/funding-groups/intersect-dark.svg',
      permission: 'Shown with permission',
    };
    const withLogo = entityProfileFromBody({
      ...kijani,
      identity: {
        ...kijani.identity,
        logo: { ...kijani.identity.name, value: logo },
      },
    });
    expect(withLogo.status === 'found' && entityLogoUrl(withLogo.value)).toBe(
      logo.light,
    );
    expect(
      entityProfileFromBody({
        ...kijani,
        identity: {
          ...kijani.identity,
          logo: {
            ...kijani.identity.name,
            value: { ...logo, light: 'https://evil.example/x.svg' },
          },
        },
      }).status,
    ).toBe('failed');
  });
});

describe('getEntityProfile', () => {
  test('maps 404, failures and malformed slugs without guessing', async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValueOnce(answer(200, kijani));
    expect((await getEntityProfile('kijani-labs')).status).toBe('found');
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/entities\/kijani-labs$/);
    fetchMock.mockResolvedValueOnce(answer(404));
    expect(await getEntityProfile('nobody')).toEqual({ status: 'not-found' });
    fetchMock.mockResolvedValueOnce(answer(503));
    expect(await getEntityProfile('kijani-labs')).toEqual({ status: 'failed' });
    fetchMock.mockRejectedValueOnce(new Error('offline'));
    expect(await getEntityProfile('kijani-labs')).toEqual({ status: 'failed' });
    expect(await getEntityProfile('Bad Slug')).toEqual({ status: 'not-found' });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  test('reads every page of a list, and fails on a bad page', async () => {
    vi.stubGlobal('fetch', fetchMock);
    const rows = kijani.proposals.data;
    fetchMock
      .mockResolvedValueOnce(answer(200, { data: rows, totalPages: 2 }))
      .mockResolvedValueOnce(
        answer(200, { data: rows.slice(0, 2), totalPages: 2 }),
      );
    expect(await getEntityList('kijani-labs', 'proposals')).toHaveLength(5);
    expect(fetchMock.mock.calls[1][0]).toMatch(
      /entities\/kijani-labs\/proposals\?page=2&pageSize=100$/,
    );
    fetchMock.mockResolvedValueOnce(answer(500));
    await expect(
      getEntityList('kijani-labs', 'governance-actions'),
    ).rejects.toThrow();
  });

  test('lists published slugs page by page and stops at a failed page', async () => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock
      .mockResolvedValueOnce(
        answer(200, {
          data: [{ slug: 'kijani-labs' }, { slug: 'Bad' }],
          totalPages: 3,
        }),
      )
      .mockResolvedValueOnce(
        answer(200, { data: [{ slug: 'intersect' }], totalPages: 3 }),
      )
      .mockResolvedValueOnce(answer(503));
    expect(await getEntitySlugs()).toEqual(['kijani-labs', 'intersect']);
    expect(fetchMock.mock.calls[1][0]).toMatch(/\/entities\?page=2$/);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
