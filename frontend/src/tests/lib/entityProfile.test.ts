import { afterEach, describe, expect, test, vi } from 'vitest';
import kijani from '../../../cypress/fixtures/entity-profile.json';
import { urls } from '@/constants/urls';
import {
  entityLogo,
  entityProfileFromBody,
  entityStatus,
  hasOwnFigures,
  type EntityProfile,
} from '@/lib/entityProfile';
import {
  getEntityList,
  getEntityProfile,
  getEntitySlugs,
} from '@/services/requests/getEntityProfile';

vi.mock('@/constants/urls', async (original) => ({
  ...(await original<typeof import('@/constants/urls')>()),
  urls: { baseServerUrl: 'https://api.test' },
}));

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

  test.each(['https://api.test/v1/', '/api', ''])(
    'reads approved uploaded logos and resolves them against API base %s',
    (base) => {
      const previous = urls.baseServerUrl;
      (urls as { baseServerUrl: string }).baseServerUrl = base;
      try {
        const path = '/entity-logos/89a9e3b2-e031-4d18-bcb8-c530008f6ae4';
        const result = entityProfileFromBody({
          ...kijani,
          identity: {
            ...kijani.identity,
            logo: {
              ...kijani.identity.name,
              source: 'entity',
              value: { light: path, dark: path, permission: 'Consented logo' },
            },
          },
        });
        expect(result.status).toBe('found');
        expect(result.status === 'found' && entityLogo(result.value)).toEqual({
          light: `${base.replace(/\/$/, '')}${path}`,
          dark: `${base.replace(/\/$/, '')}${path}`,
          plate: 'light',
        });
      } finally {
        (urls as { baseServerUrl: string }).baseServerUrl = previous;
      }
    },
  );

  test.each([
    '/entity-logos/not-a-uuid',
    '/entity-logos/89a9e3b2-e031-4d18-bcb8-c530008f6ae4/extra',
    '//evil.example/logo.png',
    '/entity-logos/../private',
  ])('refuses an unsafe uploaded logo path %s', (path) => {
    expect(
      entityProfileFromBody({
        ...kijani,
        identity: {
          ...kijani.identity,
          logo: {
            ...kijani.identity.name,
            value: { light: path, dark: path, permission: 'Logo' },
          },
        },
      }).status,
    ).toBe('failed');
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
    expect(hasOwnFigures(profile)).toBe(true);
    const { proposals, funds, ...group } = profile;
    expect(hasOwnFigures(group)).toBe(false);
    // One without the other is outside the contract, not a group-entity.
    expect(entityProfileFromBody({ ...group, proposals }).status).toBe(
      'failed',
    );
    expect(entityProfileFromBody({ ...group, funds }).status).toBe('failed');
    expect(entityProfileFromBody(group).status).toBe('found');
    expect(entityLogo(profile)).toBeNull();
    const logo = {
      light: '/images/funding-groups/intersect.svg',
      dark: '/images/funding-groups/intersect-dark.svg',
      permission: 'Shown with permission',
      lightTreatment: 'Official white file on fixed dark neutral plate',
    };
    const withLogo = entityProfileFromBody({
      ...kijani,
      identity: {
        ...kijani.identity,
        logo: { ...kijani.identity.name, value: logo },
      },
    });
    expect(withLogo.status === 'found' && entityLogo(withLogo.value)).toEqual({
      light: logo.light,
      dark: logo.dark,
      plate: 'dark',
    });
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

describe('linked wallets from the wallet-link API (#516)', () => {
  const id = `gov_action1${'q'.repeat(59)}`;
  const wallet = {
    id: '6f4f8a0e-3b0a-4d6e-9f7a-1c2b3d4e5f60',
    stakeAddress: 'stake1uxmsp56yqhm2eqg0fk3e6ud3cfxr57nj98ysfqqyqlycnzcc5xe6',
    action: { ref: `${'a'.repeat(64)}#0`, id, title: null },
    method: 'signed_message_offline',
    state: 'last_confirmed',
    provedAt: '2025-11-20T10:00:00.000Z',
    sharedWithActions: 66,
  };
  test('maps a link in force onto the public row, naming an untitled action by its id', () => {
    const found = entityProfileFromBody({ ...kijani, linkedWallets: [wallet] });
    expect(found.status).toBe('found');
    if (found.status !== 'found') return;
    expect(found.value.linkedWallets).toEqual([
      {
        stakeAddress: wallet.stakeAddress,
        action: { title: id, href: `/cardano-governance-actions/${id}` },
        method: 'signed-message',
        provedAt: wallet.provedAt,
        otherActions: 66,
      },
    ]);
  });
  test('shows a link proved by a transaction, checked by the chain or by a person (#520)', () => {
    for (const method of ['transaction', 'transaction_reviewed']) {
      const found = entityProfileFromBody({
        ...kijani,
        linkedWallets: [{ ...wallet, method }],
      });
      expect(found.status).toBe('found');
      if (found.status !== 'found') return;
      expect(found.value.linkedWallets[0].method).toBe('transaction');
    }
  });

  test('a link it cannot read fails the profile instead of guessing', () => {
    for (const bad of [
      { ...wallet, method: 'transfer' },
      { ...wallet, sharedWithActions: -1 },
      { ...wallet, action: { ...wallet.action, id: 'javascript:alert(1)' } },
    ])
      expect(
        entityProfileFromBody({ ...kijani, linkedWallets: [bad] }).status,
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
    // An alias naming itself would redirect forever: it is a failed read.
    fetchMock.mockResolvedValueOnce(
      answer(200, { slug: 'kijani-labs', redirected: true }),
    );
    expect(await getEntityProfile('kijani-labs')).toEqual({ status: 'failed' });
    fetchMock.mockResolvedValueOnce(
      answer(200, { slug: 'kijani-labs', redirected: true }),
    );
    expect(await getEntityProfile('old-kijani')).toEqual({
      status: 'moved',
      slug: 'kijani-labs',
    });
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
    expect(String(fetchMock.mock.calls[1][0])).toMatch(/\/entities\?page=2$/);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
