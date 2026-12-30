import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { EntityProfile } from '@/components/entities/EntityProfile';
import { EntityProfileClient } from '@/components/entities/EntityProfileClient';
import {
  entityProfileFromBody,
  type EntityProfile as Profile,
} from '@/lib/entityProfile';
import fixture from '../../../../cypress/fixtures/entity-profile.json';
import en from '../../../../messages/en.json';
import de from '../../../../messages/de.json';
import { expectNoAxeViolations } from '../ui/helpers';

vi.mock('@/services/requests/getEntityMe', () => ({
  getEntityMe: async () => ({ state: 'not_signed_in', claimPending: false }),
}));

vi.mock('@/hooks/usePreferences', () => ({
  usePreferences: () => ({
    preferences: {
      adaAmounts: 'short',
      dates: 'date',
      explorer: 'cardanoscan',
      governanceActionView: '1694',
    },
  }),
}));

const replace = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/en/cardano-treasury-funded-entities/kijani-labs',
  useRouter: () => ({ replace }),
}));

const kijani = fixture as Profile;
const withStatus = (
  value: Profile['identity']['status']['value'],
  wallets = 0,
): Profile => ({
  ...kijani,
  identity: {
    ...kijani.identity,
    status: { ...kijani.identity.status, value },
  },
  linkedWallets: Array.from({ length: wallets }, (_, i) => ({
    stakeAddress: `stake1uxmsp56yqhm2eqg0fk3e6ud3cfxr57nj98ysfqqyqlycnzcc5xe6${i}`,
    action: {
      title: 'Open-source audit',
      href: '/cardano-governance-actions/x',
    },
    method: 'signed-message' as const,
    provedAt: '2026-11-20',
    otherActions: 0,
  })),
});

function view(ui: ReactNode, locale: 'en' | 'de' = 'en') {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <NextIntlClientProvider
        locale={locale}
        messages={locale === 'de' ? de : en}
        now={new Date('2026-12-04T12:00:00Z')}
        timeZone="UTC"
      >
        {ui}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
const profile = (value: Profile, onRetry = () => {}) =>
  view(
    <EntityProfile
      slug={value.slug}
      result={{ status: 'found', value }}
      onRetry={onRetry}
    />,
  );
const sections = () =>
  [...document.querySelectorAll('[data-entity-section]')].map((node) =>
    node.getAttribute('data-entity-section'),
  );

afterEach(() => vi.unstubAllGlobals());

describe('entity profile', () => {
  test('translates sample funding outcomes, not a group step with the same key and label', () => {
    const proposals = kijani.proposals!;
    const custom = {
      ...proposals.data[1],
      id: '12345',
      title: 'Group-authored title',
      status: { key: 'funded', label: 'Funded' },
    };
    const value = {
      ...kijani,
      proposals: { ...proposals, data: [custom, ...proposals.data.slice(1)] },
    };
    view(
      <EntityProfile
        slug={value.slug}
        result={{ status: 'found', value }}
        onRetry={() => {}}
      />,
      'de',
    );
    expect(screen.getByText('Finanziert')).toBeVisible();
    expect(screen.getByText('Nicht finanziert')).toBeVisible();
    expect(screen.getByText('Funded').closest('[translate]')).toHaveAttribute(
      'translate',
      'no',
    );
    expect(
      screen.getByRole('link', { name: 'Group-authored title' }),
    ).toBeVisible();
  });

  test('one h1, h2 sections in the order of spec 17 section 6.1, and the head', async () => {
    const { container } = profile(kijani);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Kijani Labs' }),
    ).toBeVisible();
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent),
    ).toEqual([
      'Identity',
      'Governance actions (3)',
      'Off-chain proposals (5)',
      'Funds',
      'Linked wallets',
      'Something wrong on this page?',
    ]);
    expect(sections()).toEqual([
      'identity',
      'governance-actions',
      'proposals',
      'funds',
      'linked-wallets',
      'dispute',
    ]);
    expect(screen.getByText('Company')).toBeVisible();
    expect(screen.getByText('Not claimed')).toBeVisible();
    expect(
      screen.getByText(
        'Built from the public record. Nobody from Kijani Labs has claimed this profile.',
      ),
    ).toBeVisible();
    const tabs = screen.getByRole('navigation', { name: 'Entity sections' });
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((a) => [a.textContent, a.getAttribute('href')]),
    ).toEqual([
      ['Profile', '/en/cardano-treasury-funded-entities/kijani-labs'],
      [
        'Body of work',
        '/en/cardano-treasury-funded-entities/kijani-labs/body-of-work',
      ],
      ['Record', '/en/cardano-treasury-funded-entities/kijani-labs/record'],
    ]);
    expect(screen.queryByText('Is this you?')).toBeNull();
    await expectNoAxeViolations(container);
  });

  test('an approved uploaded logo reaches the profile image on the API host', () => {
    const previous = window.__1694_PUBLIC_ENV__;
    window.__1694_PUBLIC_ENV__ = { apiBase: 'https://api.test/v1' };
    try {
      const path = '/entity-logos/89a9e3b2-e031-4d18-bcb8-c530008f6ae4';
      const result = entityProfileFromBody({
        ...kijani,
        identity: {
          ...kijani.identity,
          logo: {
            value: { light: path, dark: path, permission: 'Consented logo' },
            source: 'entity',
            recordedOn: '2026-12-05',
          },
        },
      });
      expect(result.status).toBe('found');
      if (result.status !== 'found')
        throw new Error('Expected published profile');
      const { container } = profile(result.value);
      expect(
        screen.getByRole('heading', { level: 1, name: 'Kijani Labs' }),
      ).toBeVisible();
      expect(
        container.querySelector('[data-entity-tile="logo"]'),
      ).toHaveAttribute('src', `https://api.test/v1${path}`);
    } finally {
      window.__1694_PUBLIC_ENV__ = previous;
    }
  });

  test.each([
    ['public_record', "Logo from the entity's public website or profile."],
    ['entity', 'Logo shown with permission.'],
  ] as const)('a logo from %s says where it came from', (source, line) => {
    const path = '/images/funding-groups/big-blymp-0.png';
    profile({
      ...kijani,
      identity: {
        ...kijani.identity,
        logo: {
          value: { light: path, dark: path, permission: 'Recorded' },
          source,
          recordedOn: '2026-12-28',
        },
      },
    });
    expect(screen.getByText(line)).toBeVisible();
  });

  test('every identity detail says where it came from, links leave 1694.io', () => {
    profile({
      ...kijani,
      identity: {
        ...kijani.identity,
        description: {
          value: 'Tunawakilisha wamiliki wa ada.',
          source: 'entity',
          recordedOn: '2026-11-14',
        },
      },
    });
    const identity = document.querySelector(
      '[data-entity-section="identity"]',
    )!;
    const about = within(identity as HTMLElement).getByText(
      'Tunawakilisha wamiliki wa ada.',
    );
    expect(about).toHaveAttribute('translate', 'no');
    expect(
      within(identity as HTMLElement).getByText(
        'From the entity · 14 November 2026',
      ),
    ).toBeVisible();
    expect(
      within(identity as HTMLElement).getByText(
        'From the public record · read 2 December 2026',
      ),
    ).toBeVisible();
    const website = screen.getByRole('link', {
      name: 'Website: kijanilabs.example. Leaves 1694.io, opens in a new tab',
    });
    expect(website).toHaveAttribute('href', 'https://kijanilabs.example');
    expect(website).toHaveAttribute('target', '_blank');
    expect(
      screen.getByText('No logo: we show a logo only with permission.'),
    ).toBeVisible();
  });

  test('governance actions show their tie, the action link, and no All link at three', () => {
    profile(kijani);
    const list = document.querySelector(
      '[data-entity-section="governance-actions"]',
    ) as HTMLElement;
    expect(within(list).getAllByRole('article')).toHaveLength(3);
    expect(within(list).getAllByText('Treasury withdrawal')).toHaveLength(2);
    expect(within(list).getByText('Info action')).toBeVisible();
    expect(within(list).getByText('Voting open')).toBeVisible();
    expect(
      within(list).getByText(
        'Tied to this entity by a person at Lido Nation · 9 September 2026',
      ),
    ).toBeVisible();
    expect(
      within(list).getByRole('link', {
        name: 'View the action: Work plan for 2027: request for comment',
      }),
    ).toHaveAttribute(
      'href',
      `/en/cardano-governance-actions/${kijani.governanceActions.data[2].id}`,
    );
    expect(within(list).queryByRole('button', { name: /^All/ })).toBeNull();
  });

  test('a treasury withdrawal shows the ada it asks for; other actions show no amount', () => {
    const [first, second] = kijani.governanceActions.data;
    profile({
      ...kijani,
      governanceActions: {
        ...kijani.governanceActions,
        data: [
          { ...first, withdrawalTotalLovelace: '1917224000000' },
          { ...second, withdrawalTotalLovelace: null },
        ],
      },
    });
    const cards = within(
      screen.getByRole('region', { name: /^Governance actions/ }),
    ).getAllByRole('article');
    expect(cards[0]).toHaveTextContent(/Requested: ₳\s?1,917,224/);
    expect(cards[1]).not.toHaveTextContent('Requested');
  });

  test('"All n proposals" reads the full list in place', async () => {
    const rows = [
      ...kijani.proposals!.data,
      {
        ...kijani.proposals!.data[0],
        id: '9',
        title: 'Pool monitoring dashboard',
      },
      { ...kijani.proposals!.data[1], id: '10', title: 'Fifth proposal' },
    ];
    const fetchMock = vi.fn(
      async (_url: string) =>
        new Response(JSON.stringify({ data: rows, totalPages: 1 }), {
          status: 200,
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    profile(kijani);
    const list = document.querySelector(
      '[data-entity-section="proposals"]',
    ) as HTMLElement;
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    expect(
      within(list).getByRole('link', {
        name: 'Open-source stake pool tooling, 2026',
      }),
    ).toHaveAttribute('href', '/en/cardano-governance-proposals/1200');
    expect(
      within(list).getAllByText('Intersect · Cardano Budget 2026'),
    ).toHaveLength(2);
    fireEvent.click(
      within(list).getByRole('button', { name: 'All 5 proposals' }),
    );
    expect(
      await within(list).findByText('Pool monitoring dashboard'),
    ).toBeVisible();
    expect(within(list).getAllByRole('listitem')).toHaveLength(5);
    expect(within(list).queryByRole('button')).toBeNull();
    expect(within(list).getByRole('list')).toHaveFocus();
    expect(String(fetchMock.mock.calls[0][0])).toMatch(
      /entities\/kijani-labs\/proposals\?page=1&pageSize=100$/,
    );
  });

  test('funds: an amount with its source, a true zero, and the stub with its call to action', () => {
    profile(kijani);
    const funds = document.querySelector(
      '[data-entity-section="funds"]',
    ) as HTMLElement;
    expect(
      within(funds).getByRole('figure', {
        name: 'On chain, read 2 December 2026: 1,840,000 ada',
      }),
    ).toBeVisible();
    expect(within(funds).getAllByText(/On chain · read/)[0]).not.toHaveClass(
      'sr-only',
    );
    expect(within(funds).getByText('The chain shows none.')).toBeVisible();
    expect(
      within(funds).getByText('Kijani Labs has not published this figure.'),
    ).toBeVisible();
    expect(
      within(funds).getByRole('link', {
        name: /Are you Kijani Labs\? Claim this profile to publish it/,
      }),
    ).toHaveAttribute(
      'href',
      '/en/cardano-treasury-funded-entities/kijani-labs/claim',
    );
  });

  test('funds: the entity’s own figure, not attributable, and milestones', () => {
    profile({
      ...kijani,
      funds: {
        kind: 'figures',
        awarded: {
          kind: 'amount',
          amount: '780000000000000',
          source: {
            kind: 'reported',
            reports: [
              {
                name: 'Intersect',
                url: 'https://intersect.example',
                readAt: '2026-12-02',
              },
            ],
            readAt: '2026-12-02',
          },
        },
        distributed: { kind: 'milestones', completed: 3, total: 8 },
        returned: {
          kind: 'not attributable',
          reason: 'return-shared-by-cycle',
        },
      },
    });
    const funds = document.querySelector(
      '[data-entity-section="funds"]',
    ) as HTMLElement;
    expect(within(funds).getByText(/Intersect · read/)).toBeVisible();
    expect(within(funds).getByText('₳ 780,000,000.00')).toBeVisible();
    expect(
      within(funds).getByRole('heading', { name: 'Milestones completed' }),
    ).toBeVisible();
    expect(within(funds).getByText('3 of 8')).toBeVisible();
    expect(within(funds).getByText('Not attributable')).toBeVisible();
    expect(
      within(funds).getByText(
        'The return was made for several proposals at once, so it cannot be split between them.',
      ),
    ).toBeVisible();
    expect(within(funds).queryByText('₳ 0.00')).toBeNull();
    profile({
      ...kijani,
      funds: {
        ...kijani.funds!,
        awarded: {
          kind: 'amount',
          amount: '1840000000000',
          source: { kind: 'entity', recordedOn: '2026-11-20' },
        },
      },
    });
    expect(
      screen.getByRole('figure', {
        name: 'Figure from Kijani Labs, 20 November 2026: 1,840,000 ada',
      }),
    ).toBeVisible();
  });

  describe('funds: what makes up an awarded total (#908)', () => {
    const ada = (amount: string) => ({ ticker: 'ADA', amount });
    const action = `${'a'.repeat(64)}#0`;
    const untitled = `${'b'.repeat(64)}#1`;
    const awarded = {
      kind: 'amount',
      amount: '6500000',
      source: { kind: 'on chain', readAt: '2026-12-28' },
    } as const;
    const withAwards = (awardItems: Profile['awardItems']): Profile => ({
      ...kijani,
      awardedTotals: { totals: [ada('8.5')], missing: ['shared'] },
      awardItems,
      funds: { ...kijani.funds!, awarded },
    });
    const items: Profile['awardItems'] = [
      { kind: 'action', id: action, title: 'Fund the node', amount: ada('4') },
      { kind: 'proposal', id: 'p-1', title: 'Pool tools', amount: ada('2.5') },
      { kind: 'catalyst', amount: ada('2') },
      {
        kind: 'proposal',
        id: 'p-2',
        title: 'Paid in dollars',
        amount: { ticker: 'USDM', amount: '10' },
      },
      {
        kind: 'action',
        id: untitled,
        title: null,
        ticker: 'ADA',
        notCounted: 'shared',
      },
      {
        kind: 'proposal',
        id: 'p-3',
        title: null,
        ticker: 'ADA',
        notCounted: 'unpublished',
      },
    ];
    const open = (metric: string) => {
      const box = screen.getByRole('region', { name: metric });
      const trigger = within(box).getByRole('button', {
        name: `What makes up this total: ${metric}`,
      });
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(within(box).queryByText('Fund the node')).toBeNull();
      fireEvent.click(trigger);
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      return box;
    };
    const rows = (box: HTMLElement) => [
      ...box.querySelectorAll<HTMLElement>('[data-award-item]'),
    ];

    test('lists every award with its amount and links to its page', async () => {
      const { container } = profile(withAwards(items));
      const box = open('Awarded by all programs');
      const all = rows(box);
      expect(all).toHaveLength(6);
      expect(
        within(box).getByRole('link', { name: 'Fund the node' }),
      ).toHaveAttribute(
        'href',
        expect.stringContaining(encodeURIComponent(action)),
      );
      expect(
        within(box).getByRole('link', { name: 'Pool tools' }),
      ).toHaveAttribute('href', expect.stringContaining('p-1'));
      expect(all[0]).toHaveTextContent('4');
      expect(all[2]).toHaveTextContent('Project Catalyst proposals');
      expect(all[3]).toHaveTextContent('10 USDM');
      await expectNoAxeViolations(container);
    });

    test('marks what is left out with the reason and no amount', () => {
      profile(withAwards(items));
      const [shared, unlisted] = rows(open('Awarded by all programs')).slice(4);
      expect(shared).toHaveTextContent('Title not available yet');
      expect(shared).toHaveTextContent(
        'Not counted: shared with another entity',
      );
      expect(within(shared).getByRole('link')).toBeVisible();
      expect(shared).not.toHaveTextContent('₳');
      // A proposal that no round lists has no page to open.
      expect(unlisted).toHaveTextContent('p-3');
      expect(unlisted).toHaveTextContent('Not counted: no published amount');
      expect(within(unlisted).queryByRole('link')).toBeNull();
    });

    test('the awarded total is shown once', () => {
      profile(withAwards(items));
      expect(
        screen.getAllByRole('heading', { level: 3, name: /^Awarded/ }),
      ).toHaveLength(1);
      expect(
        screen.getAllByRole('button', { name: /What makes up this total/ }),
      ).toHaveLength(1);
    });

    test('the ada total lists only its own awards', () => {
      profile({ ...withAwards(items), awardedTotals: undefined });
      const all = rows(open('Awarded'));
      expect(all).toHaveLength(4);
      expect(all.map((row) => row.textContent).join()).not.toMatch(
        /Catalyst|USDM/,
      );
    });

    test('explains a total that is missing because every award is shared', () => {
      profile({
        ...withAwards([items[4]]),
        awardedTotals: { totals: [], missing: ['shared'] },
        funds: {
          ...kijani.funds!,
          awarded: {
            kind: 'not attributable',
            reason: 'shared-between-entities',
          },
        },
      });
      expect(rows(open('Awarded'))).toHaveLength(1);
    });

    test("names the entity's own figure, and is absent from an older API", () => {
      const own = profile(withAwards([{ kind: 'entity', amount: ada('6.5') }]));
      expect(rows(open('Awarded by all programs'))[0]).toHaveTextContent(
        'Reported by Kijani Labs',
      );
      own.unmount();
      profile(withAwards(undefined));
      expect(
        screen.queryByRole('button', { name: /What makes up this total/ }),
      ).toBeNull();
    });

    test('refuses an award without an amount or a reason', () => {
      const body = (item: object) => ({ ...kijani, awardItems: [item] });
      expect(entityProfileFromBody(body(items[0]))).toMatchObject({
        status: 'found',
        value: { awardItems: [items[0]] },
      });
      expect(
        entityProfileFromBody(body({ kind: 'action', id: 'x', title: null })),
      ).toEqual({ status: 'failed' });
    });
  });

  test('funds: USDM is in the total of every program, with no card of its own', async () => {
    const paidInUsdm: NonNullable<Profile['funds']>['paidInUsdm'] = {
      kind: 'amount',
      currency: 'USDM',
      amount: '791390.75',
      source: { kind: 'reported', reports: [], readAt: '2026-12-28' },
    };
    const usdm = { ticker: 'USDM', amount: '791390.75' };
    const funds = () =>
      document.querySelector('[data-entity-section="funds"]') as HTMLElement;
    const headings = () =>
      within(funds())
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent);
    const all = 'Awarded by all programs';
    const ada = ['Distributed', 'Returned to the treasury'];

    const both = profile({
      ...kijani,
      awardedTotals: { totals: [{ ticker: 'ADA', amount: '5' }, usdm] },
      funds: { ...kijani.funds!, paidInUsdm },
    });
    expect(headings()).toEqual([all, ...ada]);
    expect(
      within(funds()).getByRole('region', { name: all }),
    ).toHaveTextContent('791,390.75 USDM');
    expect(within(funds()).getAllByText('USDM')).toHaveLength(1);
    await expectNoAxeViolations(both.container);
    both.unmount();

    const only = profile({
      ...kijani,
      awardedTotals: { totals: [usdm] },
      funds: { ...kijani.funds!, paidInUsdm, onlyUsdm: true },
    });
    expect(headings()).toEqual([all]);
    expect(within(funds()).queryByText('Not published')).toBeNull();
    only.unmount();

    const shared = profile({
      ...kijani,
      awardedTotals: { totals: [], missing: ['shared'] },
      funds: {
        ...kijani.funds!,
        paidInUsdm: {
          kind: 'not attributable',
          reason: 'shared-between-entities',
        },
        onlyUsdm: true,
      },
    });
    expect(headings()).toEqual([all]);
    expect(
      within(funds()).getByRole('region', { name: all }),
    ).toHaveTextContent('Not attributable');
    shared.unmount();

    const unread = profile({
      ...kijani,
      awardedTotals: { totals: [], missing: ['unpublished', 'catalyst'] },
    });
    expect(headings()).toEqual(['Awarded', ...ada]);
    expect(funds()).toHaveTextContent(
      'Project Catalyst amounts are not included right now.',
    );
    unread.unmount();

    profile(kijani);
    expect(headings()).toEqual(['Awarded', ...ada]);
  });

  test('funds: two payment records of an ada total are named once', () => {
    const report = {
      name: 'Payment record in the transaction',
      readAt: '2026-12-28',
    };
    profile({
      ...kijani,
      funds: {
        ...kijani.funds!,
        distributed: {
          kind: 'amount',
          amount: '1213500000000',
          source: {
            kind: 'reported',
            reports: [
              { ...report, url: 'https://example.org/1' },
              { ...report, url: 'https://example.org/2' },
            ],
            readAt: '2026-12-28',
          },
        },
      },
    });
    const distributed = screen.getByRole('region', { name: 'Distributed' });
    expect(
      distributed.textContent?.match(/Payment record in the transaction/g),
    ).toHaveLength(1);
  });

  const paidOut = (awarded: object, distributed: object) =>
    profile({
      ...kijani,
      awardedTotals: undefined,
      funds: {
        kind: 'figures',
        awarded,
        distributed,
        returned: { kind: 'not published' },
      } as typeof kijani.funds,
    });
  const onChain = { kind: 'on chain', readAt: '2026-12-30' };
  const paidShare = () => document.querySelector('[data-distributed-share]');

  test('funds: a bar shows how much of the awarded ada was distributed', () => {
    paidOut(
      { kind: 'amount', amount: '3126000000000', source: onChain },
      { kind: 'amount', amount: '2589420000000', source: onChain },
    );
    const distributed = screen.getByRole('region', { name: 'Distributed' });
    expect(paidShare()).toHaveTextContent('82.8% of ₳ 3,126,000.00 awarded');
    const bar = distributed.querySelector('progress')!;
    expect(bar.value / bar.max).toBeCloseTo(0.8283, 4);
    expect(paidShare()).not.toHaveTextContent('other currencies');
  });

  test('funds: the share leaves out payments in other currencies and says so', () => {
    paidOut(
      { kind: 'amount', amount: '100000000', source: onChain },
      {
        kind: 'amount',
        amount: '48000000',
        source: onChain,
        tokens: [{ ticker: 'USDCx', amount: '9.5' }],
      },
    );
    expect(paidShare()).toHaveTextContent(
      'Counts ada only. Payments in other currencies are not in this share.',
    );
  });

  test('funds: an almost complete payout is not rounded up to 100%', () => {
    paidOut(
      { kind: 'amount', amount: '100000000', source: onChain },
      { kind: 'amount', amount: '99990000', source: onChain },
    );
    expect(paidShare()).toHaveTextContent('99.9% of');
  });

  const amount = (value: string, rest = {}) => ({
    kind: 'amount',
    amount: value,
    source: onChain,
    ...rest,
  });
  test.each([
    ['no awarded amount', { kind: 'not published' }, amount('5')],
    [
      'nothing distributed is published',
      amount('5'),
      { kind: 'not published' },
    ],
    ['more was distributed than awarded', amount('5'), amount('6')],
    [
      'the two leave out different shared actions',
      amount('5', { excludesShared: 1 }),
      amount('4'),
    ],
  ])('funds: no bar when %s', (_, awarded, distributed) => {
    paidOut(awarded, distributed);
    expect(paidShare()).toBeNull();
  });

  test('funds: actions shared with other recipients are named beside each total', () => {
    profile({
      ...kijani,
      funds: {
        kind: 'figures',
        awarded: {
          kind: 'amount',
          amount: '5000000',
          source: { kind: 'on chain', readAt: '2026-12-02' },
          excludesShared: 2,
        },
        distributed: {
          kind: 'milestones',
          completed: 3,
          total: 8,
          excludesShared: 1,
        },
        returned: { kind: 'not published' },
      },
    });
    const funds = document.querySelector(
      '[data-entity-section="funds"]',
    ) as HTMLElement;
    expect(
      within(funds).getByText(
        'Leaves out 2 actions shared with other entities.',
      ),
    ).toBeVisible();
    expect(
      within(funds).getByText(
        'Leaves out 1 action shared with another entity.',
      ),
    ).toBeVisible();
  });

  test.each([
    [
      'unclaimed',
      0,
      'ring',
      'Not claimed',
      'Built from the public record. Nobody from Kijani Labs has claimed this profile.',
    ],
    [
      'claimed',
      0,
      'dot',
      'Claimed',
      'Claimed on 14 November 2026. A person at Lido Nation checked the claim.',
    ],
    [
      'claimed_wallet_linked',
      2,
      'tick',
      'Claimed · wallet linked',
      'Claimed on 14 November 2026. 2 wallets linked.',
    ],
  ] as const)(
    'status %s has its own words, mark and sentence',
    (status, wallets, mark, words, line) => {
      profile(withStatus(status, wallets));
      const badge = document.querySelector('[data-entity-status]')!;
      expect(badge).toHaveTextContent(words);
      expect(badge.querySelector('[data-mark]')).toHaveAttribute(
        'data-mark',
        mark,
      );
      expect(screen.getByText(line)).toBeVisible();
      const walletSection = document.querySelector(
        '[data-entity-section="linked-wallets"]',
      ) as HTMLElement;
      if (wallets)
        expect(within(walletSection).getAllByRole('listitem')).toHaveLength(
          wallets,
        );
      else
        expect(
          within(walletSection).getByText('No wallet linked.'),
        ).toBeVisible();
    },
  );

  test('a group-entity renders no figure and no proposal list anywhere, and links to its group page', () => {
    const { proposals: _p, funds: _f, ...rest } = kijani;
    profile({
      ...rest,
      identity: {
        ...rest.identity,
        name: { ...rest.identity.name, value: 'Intersect' },
      },
      alsoOn1694: {
        groups: [{ slug: 'intersect', name: 'Intersect' }],
        dreps: [],
      },
    });
    expect(document.querySelector('figure')).toBeNull();
    expect(
      document.querySelector('[data-entity-section="proposals"]'),
    ).toBeNull();
    expect(document.querySelector('[data-entity-section="funds"]')).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Go to the group page of Intersect' }),
    ).toHaveAttribute('href', '/en/cardano-mbos-groups/intersect');
    expect(sections()).toEqual([
      'identity',
      'governance-actions',
      'group',
      'linked-wallets',
      'dispute',
    ]);
  });

  test('every curated group pairing remains reachable alongside a DRep profile', () => {
    const { proposals: _p, funds: _f, ...rest } = kijani;
    profile({
      ...rest,
      alsoOn1694: {
        groups: [
          { slug: 'amaru', name: 'Amaru' },
          { slug: 'intersect', name: 'Intersect' },
        ],
        dreps: [{ id: 'drep1abc', network: 'mainnet' }],
      },
    });
    expect(screen.queryByText(/runs a funding process/)).toBeNull();
    for (const [slug, name] of [
      ['amaru', 'Amaru'],
      ['intersect', 'Intersect'],
    ])
      expect(
        screen.getByRole('link', { name: `Go to the group page of ${name}` }),
      ).toHaveAttribute('href', `/en/cardano-mbos-groups/${slug}`);
    expect(
      screen.getByRole('link', {
        name: 'Go to the DRep profile of Kijani Labs',
      }),
    ).toBeVisible();
  });

  test('also a DRep: a link block to the DRep profile', () => {
    profile({
      ...kijani,
      alsoOn1694: {
        groups: [],
        dreps: [{ id: 'drep1abc', network: 'mainnet' }],
      },
    });
    expect(sections()).toContain('also-on');
    expect(
      screen.getByRole('link', {
        name: 'Go to the DRep profile of Kijani Labs',
      }),
    ).toHaveAttribute('href', '/en/dreps/drep1abc/timeline');
  });

  test('several linked DReps: a block to each, told apart by its ID', () => {
    const ids = ['drep1abc', 'drep1xyz'];
    profile({
      ...kijani,
      alsoOn1694: {
        groups: [],
        dreps: ids.map((id) => ({ id, network: 'mainnet' })),
      },
    });
    const links = screen.getAllByRole('link', {
      name: 'Go to the DRep profile of Kijani Labs',
    });
    expect(links.map((link) => link.getAttribute('href'))).toEqual(
      ids.map((id) => `/en/dreps/${id}/timeline`),
    );
    ids.forEach((id, n) => {
      expect(links[n]).toHaveAccessibleDescription(id);
      expect(
        screen.getByRole('region', { name: `DRep profile ${id}` }),
      ).toBeVisible();
    });
  });

  test('a wallet-linked status with no published wallet never says "0 wallets linked"', () => {
    profile(withStatus('claimed_wallet_linked', 0));
    expect(document.querySelector('[data-entity-status]')).toHaveTextContent(
      'Claimed · wallet linked',
    );
    expect(
      screen.getByText(
        'Claimed on 14 November 2026. A person at Lido Nation checked the claim.',
      ),
    ).toBeVisible();
    expect(screen.queryByText(/0 wallets/)).toBeNull();
  });

  test('no governance action yet', () => {
    profile({
      ...kijani,
      governanceActions: {
        ...kijani.governanceActions,
        data: [],
        totalItems: 0,
        totalPages: 0,
      },
    });
    expect(
      screen.getByRole('heading', { name: 'Governance actions (0)' }),
    ).toBeVisible();
    expect(screen.getByText('No governance action on chain yet')).toBeVisible();
    expect(
      screen.getByText(
        'Kijani Labs is tied to off-chain proposals only. Actions appear here when one is submitted and tied to it.',
      ),
    ).toBeVisible();
  });

  test('long content: an 88-character name is whole, a long link can break', () => {
    const name =
      'Cardano Governance Research Collective of East Africa and the Swahili-speaking community';
    expect(name).toHaveLength(88);
    const url =
      'https://governance-research-collective.example/members/2026/voting-key-holders-and-rotation-schedule';
    profile({
      ...kijani,
      identity: {
        ...kijani.identity,
        name: { ...kijani.identity.name, value: name },
        links: [{ ...kijani.identity.links[0], value: url }],
      },
    });
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1).toHaveTextContent(name);
    expect(h1.className).not.toMatch(/truncate|line-clamp|text-ellipsis/);
    expect(h1).toHaveClass('wrap-anywhere');
    const link = screen.getByRole('link', { name: /^Website:/ });
    expect(link.parentElement).toHaveClass('[&>a]:break-all');
    expect(link).toHaveTextContent(url.replace('https://', ''));
  });

  test('stale: shows no out-of-date warning', () => {
    profile({ ...kijani, stale: true, readAt: '2026-11-29' });
    expect(screen.queryByText(/may be out of date/)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('entity profile page states', () => {
  test('loading: placeholders for the head and three sections', () => {
    view(
      <EntityProfile
        slug="kijani-labs"
        result={{ status: 'failed' }}
        loading
        onRetry={() => {}}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Loading the entity profile…',
    );
    expect(document.querySelectorAll('[data-skeleton]').length).toBeGreaterThan(
      4,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Loading the entity profile…',
    );
    expect(
      document.querySelector('[data-entity-state="loading"]'),
    ).not.toBeNull();
  });

  test('could not load: a panel, Try again, and the breadcrumb keeps what was asked for', async () => {
    const onRetry = vi.fn();
    const { container } = view(
      <EntityProfile
        slug="kijani-labs"
        result={{ status: 'failed' }}
        onRetry={onRetry}
      />,
    );
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'We could not load this profile',
      }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledOnce();
    const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(crumbs).getByText('kijani-labs')).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expectNoAxeViolations(container);
  });

  test('unknown address: not found, with a link to the directory', () => {
    view(
      <EntityProfile
        slug="nobody"
        result={{ status: 'not-found' }}
        onRetry={() => {}}
      />,
    );
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'We could not find that entity',
      }),
    ).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'All Cardano Entities' }),
    ).toHaveAttribute('href', '/en/cardano-treasury-funded-entities');
    expect(screen.queryByText('nobody')).toBeNull();
  });
});

describe('entity profile client', () => {
  test('Try again reads the profile once more; a moved alias replaces the address', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify(kijani), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ slug: 'kijani', redirected: true }), {
          status: 200,
        }),
      );
    vi.stubGlobal('fetch', fetchMock);
    view(
      <EntityProfileClient slug="kijani-labs" seed={{ status: 'failed' }} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Kijani Labs' }),
    ).toBeVisible();
    view(<EntityProfileClient slug="old-kijani" seed={{ status: 'failed' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await vi.waitFor(() =>
      expect(replace).toHaveBeenCalledWith(
        '/en/cardano-treasury-funded-entities/kijani',
      ),
    );
  });
});
