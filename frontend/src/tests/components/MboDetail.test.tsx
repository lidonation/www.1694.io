import { act, fireEvent, screen, within } from '@testing-library/react';
import { createAgent } from '@ui-sdk/react/agent';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { MboDetail } from '@/components/mbos/MboDetail';
import { mboGroupsSchema } from '@/lib/mboGroups';
import { mboDirectoryFixture } from '../../../scripts/mbo-directory-fixture.mjs';
import { detail, recipientDetail } from './mboDetailFixtures';
import { expectNoAxeViolations, renderUi } from './ui/helpers';

vi.mock('@/components/mbos/MboCycleFigures', () => ({
  MboCycleFigures: () => null,
  MboCycleSources: () => null,
}));
vi.mock('@/components/mbos/MboTreasuryContracts', () => ({
  MboTreasuryContracts: () => null,
}));
const nav = vi.hoisted(() => ({
  current: '',
  path: '/en/cardano-mbos-groups/intersect',
  router: { replace: vi.fn(), push: vi.fn(), refresh: vi.fn() },
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useSearchParams: () => new URLSearchParams(nav.current),
  usePathname: () => nav.path,
  useRouter: () => nav.router,
}));
const groups = mboGroupsSchema.parse(mboDirectoryFixture);
const view = (slug: string, value = detail(slug)) =>
  renderUi(<MboDetail detail={value} groups={groups} />);
const main = () => document.querySelector<HTMLElement>('[data-slot="main"]')!;
const aside = () =>
  screen.getByRole('complementary', {
    name: 'Where this comes from',
  });

beforeEach(() => {
  nav.current = '';
  vi.clearAllMocks();
});

describe('group funding evidence (#624)', () => {
  test('keeps the DAO reports exact and dated without implying a verified total', async () => {
    const { container } = view('cardano-builder-dao');
    const evidence = within(
      screen.getByRole('region', { name: 'Group funding evidence' }),
    );
    const report = within(evidence.getAllByRole('listitem')[0]);
    expect(
      report.getByText('11.1 M ADA across 34 proposals', { selector: 'q' }),
    ).toBeVisible();
    expect(report.getByText('Reported figure')).toBeVisible();
    expect(report.getByRole('link')).toHaveAttribute(
      'href',
      expect.stringMatching(/^https:\/\/gov\.tools\//),
    );
    expect(
      report.getByText('November 19, 2026', { selector: 'time' }),
    ).toHaveAttribute('datetime', '2026-11-19');
    expect(
      report.getByText(
        'Published by the group, not reconciled to chain figures.',
      ),
    ).toBeVisible();
    expect(evidence.getByText('29 projects, 18 funded')).toBeVisible();
    expect(evidence.getByText(/coverage is incomplete/i)).toBeVisible();
    expect(evidence.getByText(/not a verified on-chain amount/i)).toBeVisible();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    await expectNoAxeViolations(container);
  });

  test('keeps Intersect counters separate from its published cycle', () => {
    const group = groups.find(({ slug }) => slug === 'intersect');
    renderUi(<MboDetail detail={detail('intersect')} group={group} />);
    const evidence = within(
      screen.getByRole('region', { name: 'Group funding evidence' }),
    );
    expect(evidence.queryByText(/coverage is incomplete/i)).toBeNull();
    const rows = evidence.getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    for (const [index, value] of ['55+', '21M+', '600M+'].entries()) {
      const row = within(rows[index]);
      expect(row.getByText(value, { selector: 'q' })).toBeVisible();
      expect(row.getByText('Reported figure')).toBeVisible();
      expect(row.getByRole('link')).toHaveAttribute(
        'href',
        'https://intersectmbo.org/budget-administration-services/',
      );
    }
  });

  test('links AlphaGrowth coverage to Cardano PRIME without inventing reports', () => {
    view('alphagrowth');
    const evidence = within(
      screen.getByRole('region', { name: 'Group funding evidence' }),
    );
    expect(evidence.getByText(/coverage is incomplete/i)).toBeVisible();
    expect(
      evidence.getByRole('link', { name: /PRIME proposal page/i }),
    ).toHaveAttribute('href', 'https://alphagrowth.io/cardano-prime/');
    expect(evidence.queryByText('Reported figure')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });
});

describe('group page (#531)', () => {
  test('Intersect: full identity, focus on its heading, sources aside after the content', async () => {
    const { container } = view('intersect');
    const heading = screen.getByRole('heading', {
      level: 1,
      name: 'Intersect',
    });
    expect(heading).toHaveFocus();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const identity = within(main()).getByRole('group', { name: 'Intersect' });
    expect(identity.querySelector('img')).toBeInTheDocument();
    expect(
      within(identity).getByText('Member-based organisation'),
    ).toBeVisible();
    expect(
      within(identity).getByText(/Member-based organisation facilitating/),
    ).toBeVisible();
    const site = within(identity).getByRole('link', {
      name: 'Official website on intersectmbo.org, opens in a new tab',
    });
    expect(site).toHaveAttribute('href', 'https://intersectmbo.org/');
    expect(site).toHaveAttribute('target', '_blank');
    expect(site).toHaveTextContent('intersectmbo.org');
    expect(site.querySelector('svg')).toBeInTheDocument();
    // No invented statistics.
    expect(main()).not.toHaveTextContent(/members|founded/i);
    // Unverified recipient role: incomplete coverage, never zero funding.
    const own = screen.getByRole('region', { name: 'Funding for own work' });
    expect(
      within(own).getByText('No verified award records loaded'),
    ).toBeVisible();
    expect(own).not.toHaveTextContent(/₳\s?0\b|0 ada/);
    // Sources follow the content in the document.
    expect(
      main().compareDocumentPosition(aside()) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      within(aside()).getByRole('link', {
        name: /^Koios public API .* on api\.koios\.rest, opens in a new tab$/,
      }),
    ).toBeVisible();
    expect(within(aside()).getAllByText(/Checked/).length).toBeGreaterThan(1);
    expect(within(aside()).getByText(/not a complete inventory/)).toBeVisible();
    await expectNoAxeViolations(container);
  });

  test('Amaru and PRAGMA keep their two relationships separate, each with its own source', async () => {
    const { unmount } = view('amaru');
    const amaru = screen.getByRole('region', { name: 'Related groups' });
    const pragma = within(amaru).getByRole('link', {
      name: 'A project of: PRAGMA',
    });
    expect(pragma).toHaveAttribute('href', '/en/cardano-mbos-groups/pragma');
    expect(
      within(amaru).getByRole('link', { name: /opens in a new tab$/ }),
    ).toBeVisible();
    expect(amaru).not.toHaveTextContent('Related project');
    unmount();
    const { container } = view('pragma');
    const related = screen.getByRole('region', { name: 'Related groups' });
    expect(
      within(related).getByRole('link', { name: 'Related project: Amaru' }),
    ).toHaveAttribute('href', '/en/cardano-mbos-groups/amaru');
    expect(related).not.toHaveTextContent('A project of');
    await expectNoAxeViolations(container);
  });

  test('PRAGMA: a missing logo uses the neutral placeholder and no own-work section is invented', () => {
    view('pragma');
    const identity = screen.getByRole('group', { name: 'PRAGMA' });
    expect(
      identity.querySelector('[data-logo-placeholder]'),
    ).toBeInTheDocument();
    expect(identity.querySelector('img')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'Funding for own work' }),
    ).not.toBeInTheDocument();
  });

  test('recipient-only entry: its own awards with separate labels and evidence, no process or cycle selector', async () => {
    const value = recipientDetail();
    const { container } = renderUi(
      <MboDetail detail={value} groups={groups} />,
    );
    const own = screen.getByRole('region', { name: 'Funding for own work' });
    const record = within(own).getByRole('article', {
      name: 'Test node tooling',
    });
    expect(
      within(record).getByRole('link', { name: 'Test node tooling' }),
    ).toHaveAttribute('href', '/en/cardano-governance-proposals/test-award-1');
    const terms = within(record)
      .getAllByRole('term')
      .map((term) => term.textContent);
    expect(terms).toEqual(
      expect.arrayContaining(['Awarded', 'Paid to recipient', 'Delivery']),
    );
    expect(record).toHaveTextContent('Verified');
    expect(record).toHaveTextContent('Not published');
    expect(record).toHaveTextContent('No payment is published.');
    expect(record).toHaveTextContent('Test team report');
    expect(record).toHaveTextContent('In delivery (reported).');
    expect(
      within(record).getByRole('link', {
        name: /records\.example\.org, opens in a new tab$/,
      }),
    ).toHaveAttribute('target', '_blank');
    const disclosure = within(record).getByRole('button', {
      name: 'Where this funding came from',
    });
    fireEvent.click(disclosure);
    expect(disclosure).toHaveAttribute('aria-expanded', 'true');
    for (const label of [
      'Origin',
      'Approval process',
      'Administrator',
      'Recipient',
    ])
      expect(within(record).getByText(label)).toBeVisible();
    expect(record).toHaveTextContent('Not applicable');
    expect(record).toHaveTextContent('Not verified');
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: /Funding process|Cycle/ }),
    ).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('View budget records');
    await expectNoAxeViolations(container);
  });

  test("an agent can open an award's attribution by its name", async () => {
    const agent = createAgent();
    renderUi(<MboDetail detail={recipientDetail()} groups={groups} />);
    expect(JSON.stringify(agent.snapshot())).toContain(
      'Where this funding came from',
    );
    await act(async () => {
      const result = await agent.act({
        steps: [{ ref: 'Where this funding came from', action: 'open' }],
      });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(
      screen.getByRole('button', { name: 'Where this funding came from' }),
    ).toHaveAttribute('aria-expanded', 'true');
  });

  test('entity-linked identity shows only the name, kind and profile link', () => {
    const base = detail('amaru');
    renderUi(
      <MboDetail
        groups={groups}
        detail={{
          ...base,
          identity: {
            variant: 'entity-linked',
            slug: 'amaru',
            name: 'Amaru',
            kind: 'Group',
            kindLabel: 'Open-source project',
            identitySource: base.identity.identitySource,
            entity: {
              slug: 'amaru',
              href: '/cardano-treasury-funded-entities/amaru',
            },
          },
        }}
      />,
    );
    const identity = screen.getByRole('group', { name: 'Amaru' });
    expect(
      within(identity).getByRole('link', {
        name: 'View Cardano Entity profile',
      }),
    ).toHaveAttribute('href', '/en/cardano-treasury-funded-entities/amaru');
    expect(within(identity).getByText('Open-source project')).toBeVisible();
    expect(
      identity.querySelector('[data-link-block="entity"]'),
    ).toBeInTheDocument();
    expect(identity).not.toHaveTextContent('Funding role:');
    expect(identity.querySelector('img, [data-logo-placeholder]')).toBeNull();
    expect(
      within(identity).queryByRole('link', { name: /Official website/ }),
    ).not.toBeInTheDocument();
    expect(identity).not.toHaveTextContent('open-source Cardano node');
  });

  test('a failed own-work read keeps the identity and offers Retry; a missing related group links out', () => {
    const base = detail('amaru');
    renderUi(
      <MboDetail
        groups={groups.filter((group) => group.slug !== 'pragma')}
        detail={{
          ...base,
          ownWork: {
            status: 'read-failed',
            records: [],
            coverage: base.ownWork.coverage,
            retryable: true,
          },
        }}
      />,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Amaru',
    );
    const own = screen.getByRole('region', { name: 'Funding for own work' });
    expect(own).not.toHaveTextContent('No verified award records loaded');
    fireEvent.click(within(own).getByRole('button', { name: 'Retry' }));
    expect(nav.router.refresh).toHaveBeenCalledOnce();
    expect(
      within(screen.getByRole('region', { name: 'Related groups' })).getByRole(
        'link',
        { name: /^A project of: pragma\.io/ },
      ),
    ).toHaveAttribute('target', '_blank');
  });

  test('a failed own-work read the API does not mark retryable offers no Retry', () => {
    const base = detail('amaru');
    renderUi(
      <MboDetail
        groups={groups}
        detail={{
          ...base,
          ownWork: {
            status: 'read-failed',
            records: [],
            coverage: base.ownWork.coverage,
          },
        }}
      />,
    );
    const own = screen.getByRole('region', { name: 'Funding for own work' });
    expect(
      within(own).getByText('Funding for own work could not be loaded'),
    ).toBeVisible();
    expect(within(own).queryByRole('button')).not.toBeInTheDocument();
  });

  test('an empty coverage list draws no "Coverage limits" heading; repeated lines both render', () => {
    const base = detail('intersect');
    const { unmount } = renderUi(
      <MboDetail
        groups={groups}
        detail={{ ...base, provenance: { ...base.provenance, coverage: [] } }}
      />,
    );
    expect(
      within(aside()).queryByRole('heading', { name: 'Coverage limits' }),
    ).not.toBeInTheDocument();
    unmount();
    renderUi(
      <MboDetail
        groups={groups}
        detail={{
          ...base,
          provenance: { ...base.provenance, coverage: ['Same.', 'Same.'] },
        }}
      />,
    );
    expect(within(aside()).getAllByText('Same.')).toHaveLength(2);
  });

  test('"All MBOs & Groups" goes to the unfiltered directory', () => {
    nav.current = 'cycle=cardano-budget-2026';
    view('intersect');
    expect(
      within(main()).getByRole('link', { name: 'All MBOs & Groups' }),
    ).toHaveAttribute('href', '/en/cardano-mbos-groups');
  });
});
