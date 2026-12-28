import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ProposalOnchain } from '@/components/budget/ProposalOnchain';
import { ActionTreasury } from '@/components/governance/GovernanceActionFunding';
import { onchainEnvelope } from '@/dev/fixtures/proposalOnchain';
import {
  er0004a,
  reading,
  trackedDistributions,
  trackedProposal,
  trackedTreasury,
  type TrackedState,
} from '@/dev/fixtures/treasuryTracking';
import { locales } from '@/constants/locales';
import { resetPreferences, setPreference } from '@/lib/preferences/store';
import { detailFromEnvelope } from '@/lib/proposalDetail';
import { actionCards } from '@/services/requests/governanceActionCards.contract';
import { expectNoAxeViolations, renderUi } from '../ui/helpers';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime('2026-12-28T12:00:00Z');
});
afterEach(() => vi.useRealTimers());

type Card = 'action' | 'proposal';
const cards: Card[] = ['action', 'proposal'];
function show(
  card: Card,
  state: TrackedState,
  locale = 'en',
  catalog?: object,
) {
  if (card === 'action')
    return renderUi(
      <ActionTreasury
        treasury={actionCards.shape.treasury.parse(trackedTreasury(state))}
        status="enacted"
        groupName="Intersect"
      />,
      locale,
      catalog,
    );
  const envelope = onchainEnvelope();
  const { record } = detailFromEnvelope({
    ...envelope,
    record: { ...envelope.record, ...trackedProposal(state) },
  })!;
  return renderUi(<ProposalOnchain record={record!} />, locale, catalog);
}
/** What the page shows, without the tooltip copies kept for screen readers. */
const shownText = (container: HTMLElement) => {
  const copy = container.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[role="tooltip"]').forEach((node) => node.remove());
  return copy.textContent!.replace(/\s/g, ' ');
};
const milestones = (container: HTMLElement) =>
  [...container.querySelectorAll('ol')]
    .at(-1)!
    .querySelectorAll<HTMLElement>(':scope > li');

test.each(cards)(
  'the %s card lists all 18 milestones of ER-0004a-25 with amount, state, date and transaction',
  async (card) => {
    const { container } = show(card, 'ada');
    const rows = milestones(container);
    expect(rows).toHaveLength(18);
    expect(rows[0]).toHaveTextContent(
      /^m-0Paid.*Paid on December 8, 2025.*50,000\.00/,
    );
    expect(rows[1]).toHaveTextContent(/Cancelled on July 7, 2026/);
    expect(rows[8]).toHaveTextContent(/^m-8Milestone 9Replaced/);
    expect(rows[14]).toHaveTextContent(/^m-8Milestone 15Cancelled/);
    const links = within(rows[15].parentElement!).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(
      er0004a.map(
        ({ txHash }) => `https://cardanoscan.io/transaction/${txHash}`,
      ),
    );
    const names = links.map((link) => link.getAttribute('aria-label'));
    expect(new Set(names).size).toBe(18);
    expect(names[8]).toMatch(/^View transaction: m-8, Milestone 9/);
    expect(
      screen.getByText('Paid: 5 · Cancelled: 9 · Replaced: 4'),
    ).toBeVisible();
    expect(shownText(container)).toContain(
      'As of December 27, 2026, 09:15 UTC · block 14,366,359',
    );
    expect(
      screen.getByText(
        card === 'action'
          ? 'Matched by 1694.io to these vendor projects'
          : 'The link from the action to the contract was matched, not stated by either source.',
      ),
    ).toBeVisible();
    expect(screen.queryByText('These figures may be out of date')).toBeNull();
    await expectNoAxeViolations(container);
  },
);

test.each(cards)(
  'the %s card shows stablecoin milestones once each, with both amounts and what can be claimed',
  (card) => {
    const { container } = show(card, 'stablecoin');
    const rows = milestones(container);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toHaveTextContent(/18,474\.4974 USDM.*1\.18956/);
    expect(rows[1]).toHaveTextContent(
      /Ready to claim.*Can be claimed since August 2, 2026/,
    );
    expect(rows[2]).toHaveTextContent(
      /Scheduled.*Can be claimed from August 3, 2029/,
    );
    expect(rows[3]).toHaveTextContent(/Paused.*Paused on August 20, 2026/);
    expect(within(rows[1]).getByRole('link')).toHaveAccessibleName(
      /^View last change: MS-2/,
    );
    expect(container.querySelector('[data-bar-part]')).toBeNull();
  },
);

test.each(cards)(
  'the %s card gives a contract-only action the figures of the whole contract and no milestones',
  async (card) => {
    const { container } = show(card, 'contract');
    const region = screen.getByRole('region', {
      name: 'Whole contract: Amaru Marketing',
    });
    const facts = [...region.querySelectorAll('dl')].map((dl) =>
      [...dl.children].map((row) => row.textContent?.replace(/\u00a0/g, ' ')),
    );
    expect(facts).toEqual([
      [
        'Received from the Cardano treasury₳ 100,000.00',
        'Other money in₳ 15.85593',
        'Sent out directly₳ 60,250.00',
        'Returned to the Cardano treasury₳ 39,750.00',
        'Held now₳ 15.85593',
      ],
      [
        'Other money in50,445.080578 USDM',
        'Sent out directly50,000 USDM',
        'Held now445.080578 USDM',
      ],
      ['Other money in1', 'Sent out directly0', 'Held now1'],
    ]);
    expect(
      within(region).getByText(/for the whole contract, not for this action/),
    ).toBeVisible();
    expect(
      within(region).getByText('Amounts are in this asset’s smallest unit.'),
    ).toBeVisible();
    expect(screen.getByText(/to the contract was matched/)).toBeVisible();
    expect(screen.queryByText(/\d+ milestones?$/)).toBeNull();
    await expectNoAxeViolations(container);
  },
);

test.each(cards)(
  'the %s card keeps stale figures and warns about them',
  (card) => {
    const { container } = show(card, 'stale');
    expect(milestones(container)).toHaveLength(18);
    expect(screen.getByText('These figures may be out of date')).toBeVisible();
    expect(shownText(container)).toContain(
      'As of December 27, 2026, 09:15 UTC',
    );
  },
);

const reasons: [TrackedState, string][] = [
  ['wallet', 'Paid to an ordinary wallet. No milestones are published.'],
  ['unmatched', 'This action has not been matched to a project.'],
  ['unknown-contract', 'We do not recognise this contract yet.'],
  ['unbalanced', 'does not balance, so its figures are not shown.'],
  ['not-read', 'These figures have not been read from the chain yet.'],
  ['off', 'Treasury tracking is not running on this site.'],
];
test.each(
  cards.flatMap((card) => reasons.map((row) => [card, ...row] as const)),
)(
  'the %s card in state %s says why, and shows no zero or milestone',
  async (card, state, reason) => {
    const { container } = show(card, state);
    const said = screen.getAllByText(new RegExp(reason));
    // The proposal page has its own section for what was returned.
    expect(said).toHaveLength(card === 'proposal' ? 2 : 1);
    said.forEach((text) => expect(text).toBeVisible());
    expect(screen.getAllByText('Not available').length).toBeGreaterThan(0);
    expect(container).not.toHaveTextContent(/₳\s0/);
    expect(screen.queryByText(/\d+ milestones?$/)).toBeNull();
    expect(
      screen.queryByRole('link', { name: /Link the organisation|wallet/i }),
    ).toBeNull();
    expect(
      shownText(container).includes('Last good reading: December 27, 2026'),
    ).toBe(state === 'unbalanced');
    await expectNoAxeViolations(container);
  },
);

test.each(cards)(
  'the %s card says when a project pays for other actions too',
  (card) => {
    show(card, 'shared');
    expect(
      screen.getByText(
        'This project also pays for another action, so its figures are not this action’s alone.',
      ),
    ).toBeVisible();
  },
);

test('the date of a reading is the day in the zone its time is given in', () => {
  setPreference('timeOfDay', 'local');
  const zone = vi
    .spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
    .mockReturnValue({
      timeZone: 'Africa/Nairobi',
    } as Intl.ResolvedDateTimeFormatOptions);
  const treasury = trackedTreasury('ada');
  const { container } = renderUi(
    <ActionTreasury
      treasury={actionCards.shape.treasury.parse({
        ...treasury,
        distribution: {
          ...treasury.distribution,
          reading: { ...reading(), readAt: '2026-12-27T22:30:00.000Z' },
        },
      })}
      status="enacted"
      groupName="Intersect"
    />,
  );
  expect(shownText(container)).toContain(
    'As of December 28, 2026, 01:30 GMT+3',
  );
  zone.mockRestore();
  resetPreferences();
});

test('a contract whose return could not be read says why, not that it is a whole contract', () => {
  const envelope = onchainEnvelope();
  const { record } = detailFromEnvelope({
    ...envelope,
    record: {
      ...envelope.record,
      returned: { availability: 'not imported', reason: 'English only.' },
      distribution: {
        ...trackedDistributions.contract,
        reading: reading('unbalanced'),
        wholeContracts: [],
      },
    },
  })!;
  const { container } = renderUi(<ProposalOnchain record={record!} />);
  expect(container.querySelector('#returnedTreasury')).toHaveTextContent(
    /Not available.*does not balance/,
  );
});

test('two contracts can name a project alike, and each keeps its own list', () => {
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  const [contract] = trackedDistributions.ada.contracts;
  const envelope = onchainEnvelope();
  const { record } = detailFromEnvelope({
    ...envelope,
    record: {
      ...envelope.record,
      distribution: {
        ...trackedDistributions.ada,
        contracts: [contract, { ...contract, instance: 'f'.repeat(56) }],
      },
    },
  })!;
  renderUi(<ProposalOnchain record={record!} />);
  expect(
    screen.getAllByRole('button', { name: /^18 milestones/ }),
  ).toHaveLength(2);
  expect(errors).not.toHaveBeenCalled();
  errors.mockRestore();
});

test('progress that could not be counted is not the organisation’s to publish', () => {
  const treasury = trackedTreasury('stablecoin');
  renderUi(
    <ActionTreasury
      treasury={actionCards.shape.treasury.parse({
        ...treasury,
        distribution: {
          ...treasury.distribution,
          completed: null,
          total: null,
        },
      })}
      status="enacted"
      groupName="Intersect"
    />,
  );
  expect(screen.getByText('Not available')).toBeVisible();
  expect(
    screen.queryByRole('link', { name: /Link the organisation/ }),
  ).toBeNull();
});

test('a page with over 25 milestones starts with its lists closed, and one opens by keyboard', () => {
  const treasury = trackedTreasury('ada');
  const [contract] = treasury.distribution.contracts;
  const copies = ['A-1', 'A-2'].map((id) => ({ ...contract, id }));
  renderUi(
    <ActionTreasury
      treasury={actionCards.shape.treasury.parse({
        ...treasury,
        distribution: { ...treasury.distribution, contracts: copies },
        tracking: {
          state: 'project',
          matches: copies.map(({ id, instance }) => ({
            instanceId: instance,
            projectId: id,
            vendor: null,
          })),
        },
      })}
      status="enacted"
      groupName="Intersect"
    />,
  );
  const first = screen.getByRole('button', { name: '18 milestones A-1' });
  const second = screen.getByRole('button', { name: '18 milestones A-2' });
  expect(first).toHaveAttribute('aria-expanded', 'false');
  expect(second).toHaveAttribute('aria-expanded', 'false');
  fireEvent.keyDown(first, { key: 'Enter' });
  expect(first).toHaveAttribute('aria-expanded', 'true');
  expect(second).toHaveAttribute('aria-expanded', 'false');
});

test('contracts are read one by one: one unavailable, one still waiting for its money', () => {
  const [base] = trackedDistributions.contract.wholeContracts;
  const at = (state: string) => ({ ...base.reading, state });
  const treasury = trackedTreasury('contract');
  renderUi(
    <ActionTreasury
      treasury={actionCards.shape.treasury.parse({
        ...treasury,
        distribution: {
          ...treasury.distribution,
          reading: at('unbalanced'),
          wholeContracts: [
            {
              ...base,
              instanceId: 'one',
              label: 'One',
              reading: at('unbalanced'),
              assets: null,
              uncollected: null,
            },
            {
              ...base,
              instanceId: 'two',
              label: null,
              uncollected: '1160000000000',
            },
          ],
        },
      })}
      status="enacted"
      groupName="Amaru"
    />,
  );
  const one = screen.getByRole('region', { name: 'Whole contract: One' });
  expect(within(one).getByText('Not available')).toBeVisible();
  expect(within(one).getByText(/does not balance/)).toBeVisible();
  expect(one.querySelector('dl')).toBeNull();
  const two = screen.getByRole('region', { name: 'Whole contract: two' });
  expect(two).toHaveTextContent(
    /Approved, not yet in the contract: ₳\s1,160,000\.00/,
  );
});

test('a milestone without a label is named by its position', () => {
  const treasury = trackedTreasury('ada');
  const [contract] = treasury.distribution.contracts;
  const { container } = renderUi(
    <ActionTreasury
      treasury={actionCards.shape.treasury.parse({
        ...treasury,
        distribution: {
          ...treasury.distribution,
          contracts: [
            { ...contract, milestones: [{ ...er0004a[2], id: '3' }] },
          ],
        },
      })}
      status="enacted"
      groupName="Intersect"
    />,
  );
  expect(milestones(container)[0]).toHaveTextContent(/^Milestone 3Cancelled/);
});

test('one unreadable milestone hides the list, not the figures beside it', () => {
  const treasury = trackedTreasury('ada');
  const [contract] = treasury.distribution.contracts;
  const { container } = renderUi(
    <ActionTreasury
      treasury={actionCards.shape.treasury.parse({
        ...treasury,
        distribution: {
          ...treasury.distribution,
          contracts: [
            { ...contract, milestones: [{ ...er0004a[0], txHash: 'x' }] },
          ],
        },
      })}
      status="enacted"
      groupName="Intersect"
    />,
  );
  expect(container.querySelector('ol')).toBeNull();
  expect(container.querySelector('[data-bar-part="paid"]')).not.toBeNull();
});

test.each(locales.variants)(
  '%s renders every page state in full',
  async (locale) => {
    const { default: catalog } = await import(
      `../../../../messages/${locale}.json`
    );
    for (const state of Object.keys(trackedDistributions) as TrackedState[]) {
      const { container, unmount } = show('action', state, locale, catalog);
      expect(container.textContent, state).not.toMatch(
        /treasuryTracking\.|\{\w+\}|<\/?\w+>/,
      );
      expect(container.textContent).not.toContain('in English only');
      unmount();
    }
  },
  20_000,
);
