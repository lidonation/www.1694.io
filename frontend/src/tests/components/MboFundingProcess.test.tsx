import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { createAgent } from '@ui-sdk/react/agent';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import messages from '../../../messages/en.json';
import { MboDetail } from '@/components/mbos/MboDetail';
import type { MboGroupDetail, MboProcessCycle } from '@/lib/mboGroupDetail';
import { mboGroupsSchema } from '@/lib/mboGroups';
import { mboDirectoryFixture } from '../../../scripts/mbo-directory-fixture.mjs';
import { detail, detailFor } from './mboDetailFixtures';
import { expectNoAxeViolations, renderUi } from './ui/helpers';

const nav = vi.hoisted(() => ({
  current: '',
  path: '/en/cardano-mbos-groups/intersect',
  router: { replace: vi.fn(), push: vi.fn(), refresh: vi.fn() },
}));
vi.mock('@/components/mbos/MboTreasuryContracts', () => ({
  MboTreasuryContracts: () => null,
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useSearchParams: () => new URLSearchParams(nav.current),
  usePathname: () => nav.path,
  useRouter: () => nav.router,
}));
const groups = mboGroupsSchema.parse(mboDirectoryFixture);
const view = (value: MboGroupDetail) =>
  renderUi(<MboDetail detail={value} groups={groups} />);
const fundingProcess = () =>
  screen.getByRole('region', { name: 'Funding process' });

beforeEach(() => {
  nav.current = '';
  nav.path = '/en/cardano-mbos-groups/intersect';
  vi.clearAllMocks();
});

/** Intersect with its newest cycle replaced by a fictional time-sensitive one. */
function sample(
  patch: Partial<MboProcessCycle>,
  participation = true,
): MboGroupDetail {
  const base = detail('intersect');
  if (base.process.status !== 'published') throw new Error('fixture');
  const [newest, ...rest] = base.process.cycles;
  return {
    ...base,
    process: {
      ...base.process,
      cycles: [{ ...newest, ...patch }, ...rest],
      participation: participation ? base.process.participation : null,
    },
  };
}

describe('funding process (#532)', () => {
  test('Intersect: the model, the newest published cycle, its sourced dates and steps, the poll and the budget records', async () => {
    const { container } = view(detail('intersect'));
    const section = fundingProcess();
    expect(within(section).getByText('Per proposal on chain')).toBeVisible();
    const menu = within(section).getByRole('combobox', { name: /Cycle/ });
    expect(menu).toHaveTextContent('Cardano Budget 2026 · Closed');
    expect(
      within(section).getByText('Cardano Budget 2026 is closed', {
        exact: false,
      }),
    ).toBeVisible();
    const [start, end] = section.querySelectorAll('time');
    expect(start).toHaveAttribute('dateTime', '2026-04-16');
    expect(end).toHaveAttribute('dateTime', '2026-06-12');
    expect(
      within(section).getByRole('list', { name: 'Sources for these dates' }),
    ).toBeVisible();
    const steps = within(section).getByRole('list', {
      name: 'Through the funding process',
    });
    expect(steps.tagName).toBe('OL');
    expect(within(steps).getAllByRole('listitem')[0]).toHaveTextContent(
      'Stage 0 - Strategic Planning · On and off chain',
    );
    const decided = within(section).getByRole('region', {
      name: 'How proposals are decided',
    });
    expect(decided).toHaveTextContent('DRep poll');
    expect(decided).toHaveTextContent(
      'In Cardano Budget 2026, the threshold was at least 67% of participating DRep stake.',
    );
    expect(decided).toHaveTextContent('not the on-chain vote');
    expect(
      within(section).getByRole('link', { name: 'View budget records' }),
    ).toHaveAttribute(
      'href',
      '/en/cardano-governance-proposals?group=intersect&cycle=cardano-budget-2026',
    );
    // Closed: no participation link, and never an application call to action.
    expect(section).not.toHaveTextContent('Take part at Intersect');
    expect(document.body).not.toHaveTextContent(/apply now/i);
    await expectNoAxeViolations(container);
  });

  test('choosing a cycle writes ?cycle= and keeps the group; its record links to that exact cycle', () => {
    const { rerender } = view(detail('intersect'));
    fireEvent.click(
      within(fundingProcess()).getByRole('combobox', { name: /Cycle/ }),
    );
    fireEvent.click(
      screen.getByRole('option', { name: '2025 Cardano Budget · Closed' }),
    );
    expect(nav.router.push).toHaveBeenCalledWith(
      '/en/cardano-mbos-groups/intersect?cycle=2025-cardano-budget',
      { scroll: false },
    );
    nav.current = 'cycle=2025-cardano-budget';
    rerender(
      <NextIntlClientProvider locale="en" messages={messages}>
        <MboDetail
          detail={detailFor('intersect', '2025-cardano-budget')}
          groups={groups}
        />
      </NextIntlClientProvider>,
    );
    const section = fundingProcess();
    expect(section).toHaveTextContent(
      'In 2025 Cardano Budget, the threshold was over 50% of participating DRep stake.',
    );
    expect(
      within(section).getByRole('link', { name: 'View budget records' }),
    ).toHaveAttribute(
      'href',
      '/en/cardano-governance-proposals?group=intersect&cycle=2025-cardano-budget',
    );
  });

  test("an agent can choose a cycle by the menu's name", async () => {
    const agent = createAgent();
    view(detail('intersect'));
    await act(async () => {
      const result = await agent.act({
        steps: [
          { ref: 'Cycle', action: 'setValue', args: ['2025-cardano-budget'] },
        ],
      });
      expect(result.ok, result.error?.message).toBe(true);
    });
    expect(nav.router.push).toHaveBeenCalledWith(
      '/en/cardano-mbos-groups/intersect?cycle=2025-cardano-budget',
      { scroll: false },
    );
  });

  test('the cycle menu opens and closes by keyboard; Escape returns focus to it', async () => {
    view(detail('intersect'));
    const menu = within(fundingProcess()).getByRole('combobox', {
      name: /Cycle/,
    });
    act(() => menu.focus());
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    await waitFor(() => expect(screen.getByRole('listbox')).toBeVisible());
    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument(),
    );
    expect(menu).toHaveFocus();
    expect(nav.router.push).not.toHaveBeenCalled();
  });

  test('an unknown cycle in the address shows the valid default with a notice that outlasts the corrected address', () => {
    nav.current = 'cycle=cardano-budget-2030';
    const { rerender } = view(detailFor('intersect', 'cardano-budget-2030'));
    const notice =
      'We could not find the cycle “cardano-budget-2030”, so this shows Cardano Budget 2026.';
    expect(fundingProcess()).toHaveTextContent(notice);
    expect(nav.router.replace).toHaveBeenCalledWith(
      '/en/cardano-mbos-groups/intersect',
      { scroll: false },
    );
    nav.current = '';
    rerender(
      <NextIntlClientProvider locale="en" messages={messages}>
        <MboDetail detail={detail('intersect')} groups={groups} />
      </NextIntlClientProvider>,
    );
    expect(fundingProcess()).toHaveTextContent(notice);
    expect(nav.router.replace).toHaveBeenCalledOnce();
    expect(
      within(fundingProcess()).getByRole('combobox', { name: /Cycle/ }),
    ).toHaveTextContent('Cardano Budget 2026');
    // A valid cycle reached later, here by Back, ends the notice.
    nav.current = 'cycle=2025-cardano-budget';
    rerender(
      <NextIntlClientProvider locale="en" messages={messages}>
        <MboDetail
          detail={detailFor('intersect', '2025-cardano-budget')}
          groups={groups}
        />
      </NextIntlClientProvider>,
    );
    expect(fundingProcess()).not.toHaveTextContent(notice);
  });

  test.each([
    ['amaru', 'Per proposal on chain', 'How Amaru decided'],
    ['cardano-builder-dao', 'Lump sum up front', 'DAO member vote'],
    ['alphagrowth', 'Lump sum up front', 'Operating Group decision'],
  ])(
    '%s: dates not confirmed keeps the explanation and sources, with no selector, date line or totals',
    async (slug, model, mechanism) => {
      nav.path = `/en/cardano-mbos-groups/${slug}`;
      const { container } = view(detail(slug));
      const section = fundingProcess();
      expect(within(section).getByText(model)).toBeVisible();
      expect(
        within(section).getByRole('heading', {
          name: 'Cycle dates are not yet confirmed',
        }),
      ).toBeVisible();
      expect(section).toHaveTextContent(
        'Current cycle unavailable — dates not confirmed.',
      );
      const decided = within(section).getByRole('region', {
        name: 'How proposals are decided',
      });
      expect(decided).toHaveTextContent(mechanism);
      expect(
        within(decided).getAllByRole('link', { name: /opens in a new tab$/ })
          .length,
      ).toBeGreaterThan(0);
      // Not every group runs a DRep poll.
      expect(decided).not.toHaveTextContent(
        /the threshold was|not the on-chain vote/,
      );
      expect(within(section).queryByRole('combobox')).not.toBeInTheDocument();
      expect(section.querySelector('time')).toBeNull();
      expect(section).not.toHaveTextContent(/₳|\bada\b/);
      expect(
        within(section).getByRole('link', { name: 'View budget records' }),
      ).toHaveAttribute(
        'href',
        `/en/cardano-governance-proposals?group=${slug}`,
      );
      // The Builder DAO's member portal needs an open cycle.
      expect(section).not.toHaveTextContent('Member portal on Clarity');
      await expectNoAxeViolations(container);
    },
  );

  test('PRAGMA: the no-process panel and "Explore Amaru", with no number, selector, budget records or apply button', async () => {
    nav.path = '/en/cardano-mbos-groups/pragma';
    const { container } = view(detail('pragma'));
    const section = fundingProcess();
    expect(section).toHaveTextContent(
      'PRAGMA does not receive, administer or deploy project funding. Amaru has its own funding record.',
    );
    expect(
      within(section).getByRole('link', { name: 'Explore Amaru' }),
    ).toHaveAttribute('href', '/en/cardano-mbos-groups/amaru');
    expect(section).not.toHaveTextContent(/\d/);
    expect(within(section).queryByRole('combobox')).not.toBeInTheDocument();
    expect(section).not.toHaveTextContent(/budget records|apply|mandate/i);
    expect(section.querySelector('time')).toBeNull();
    await expectNoAxeViolations(container);
  });

  test('a no-process entry whose roles are not both sourced as none makes no funding claim', () => {
    const base = detail('pragma');
    view({
      ...base,
      fundingRoles: {
        ...base.fundingRoles,
        administrator: { status: 'unresolved' },
      },
    });
    expect(fundingProcess()).toHaveTextContent(
      'PRAGMA has no funding process of its own. Amaru has its own funding record.',
    );
    expect(fundingProcess()).not.toHaveTextContent('does not receive');
  });

  test('PRAGMA removes a cycle from the address with a notice', () => {
    nav.path = '/en/cardano-mbos-groups/pragma';
    nav.current = 'cycle=cardano-budget-2026';
    view(detailFor('pragma', 'cardano-budget-2026'));
    expect(fundingProcess()).toHaveTextContent(
      'PRAGMA has no funding cycles, so the cycle was removed from the address.',
    );
    expect(nav.router.replace).toHaveBeenCalledWith(
      '/en/cardano-mbos-groups/pragma',
      { scroll: false },
    );
  });

  test('a group with a process but no confirmed dates drops an unknown cycle with its own notice', () => {
    nav.path = '/en/cardano-mbos-groups/amaru';
    nav.current = 'cycle=amaru-treasury-withdrawal-2025';
    view(detailFor('amaru', 'amaru-treasury-withdrawal-2025'));
    expect(fundingProcess()).toHaveTextContent(
      'We could not find the cycle “amaru-treasury-withdrawal-2025”. No cycle with confirmed dates is published for this group yet.',
    );
    expect(nav.router.replace).toHaveBeenCalledWith(
      '/en/cardano-mbos-groups/amaru',
      { scroll: false },
    );
  });

  test('open with a stale record: the warning and the verified participation link, secondary and external', async () => {
    const { container } = view(sample({ state: 'open', stale: true }));
    const section = fundingProcess();
    expect(
      within(section).getByRole('combobox', { name: /Cycle/ }),
    ).toHaveTextContent('Cardano Budget 2026 · Open');
    expect(section).toHaveTextContent('This open cycle may be out of date');
    const take = within(section).getByRole('link', {
      name: 'Take part at Intersect on hydra-voting.intersectmbo.org, opens in a new tab',
    });
    expect(take).toHaveAttribute(
      'href',
      'https://hydra-voting.intersectmbo.org/',
    );
    expect(take).toHaveAttribute('target', '_blank');
    // The main action stays the budget records.
    expect(
      within(section).getByRole('link', { name: 'View budget records' }),
    ).toBeVisible();
    expect(document.body).not.toHaveTextContent(/apply now/i);
    await expectNoAxeViolations(container);
  });

  test.each([
    ['not-started', 'Not started', 'has not started yet'],
    ['ongoing', 'Ongoing', 'is ongoing'],
  ] as const)(
    '%s: its state and meaning, and no participation link',
    (state, label, meaning) => {
      view(sample({ state }));
      const section = fundingProcess();
      expect(
        within(section).getByRole('combobox', { name: /Cycle/ }),
      ).toHaveTextContent(`Cardano Budget 2026 · ${label}`);
      expect(section).toHaveTextContent(meaning);
      expect(section).not.toHaveTextContent('Take part at Intersect');
      expect(section).not.toHaveTextContent('may be out of date');
    },
  );

  test('an open cycle without a verified destination shows no participation link', () => {
    view(sample({ state: 'open' }, false));
    expect(fundingProcess()).not.toHaveTextContent('Take part');
  });

  test('a failed process read keeps the page and retries in place', () => {
    const base = detail('intersect');
    view({
      ...base,
      process: {
        status: 'read-failed',
        message: 'The funding process could not be read.',
        retryable: true,
      },
    });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Intersect',
    );
    const section = fundingProcess();
    expect(section).toHaveTextContent(
      'The funding process could not be loaded',
    );
    expect(section).not.toHaveTextContent(/dates not confirmed|budget records/);
    fireEvent.click(within(section).getByRole('button', { name: 'Retry' }));
    expect(nav.router.refresh).toHaveBeenCalledOnce();
  });
});
