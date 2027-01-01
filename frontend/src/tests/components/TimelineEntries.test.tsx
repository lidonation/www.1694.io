import { describe, expect, test, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderUi, expectNoAxeViolations } from './ui/helpers';
import {
  TimelineEntry,
  TimelineDelegationBundle,
} from '@/components/timeline/TimelineEntry';
import { TimelineEpochGroup } from '@/components/timeline/TimelineEpochGroup';
import type { TimelineApiEntry } from '../../../types/drep-timeline';
import axios from '@/services/axiosInstance';

vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));
vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => (
    <a {...props}>{children}</a>
  ),
}));
const show = (entry: TimelineApiEntry, props = {}) =>
  renderUi(
    <QueryClientProvider client={new QueryClient()}>
      <ol>
        <TimelineEntry entry={entry} drepId="drep-test" {...props} />
      </ol>
    </QueryClientProvider>,
  );
const at = { timestamp: '2026-11-01T12:00:00Z', epochNo: 590 };

describe('Timeline entries', () => {
  test.each(['poll_published', 'poll_response'])(
    '%s links to the poll without showing its private fields',
    async (type) => {
      const txHash = 'a'.repeat(64);
      const { container } = show({
        id: type,
        type,
        ...at,
        poll: { txHash, index: 1, title: 'Community priorities' },
        answer: 'secret answer',
        ciphertext: 'encrypted payload',
        evidence: 'private proof',
      });
      expect(
        screen.getByRole('link', { name: 'Community priorities' }),
      ).toHaveAttribute('href', `/cardano-governance-surveys/${txHash}/1`);
      expect(container.textContent).not.toMatch(
        /secret answer|encrypted payload|private proof/,
      );
      await expectNoAxeViolations(container);
    },
  );
  test('a budget ballot entry summarises the ballot and expands to the per-proposal votes', async () => {
    const cycleHref =
      '/cardano-governance-proposals?group=intersect&cycle=2025-cardano-budget';
    vi.mocked(axios.get).mockResolvedValue({
      data: [
        {
          ballotId: 'ballot2025',
          title: '2025 Cardano Budget',
          cycleHref,
          startsAt: null,
          endsAt: null,
          votingPower: null,
          proposals: [
            {
              id: 'c'.repeat(24),
              title: 'A budget proposal',
              votes: ['No'],
              resultState: 'historical-final',
            },
          ],
        },
      ],
    });
    const { container } = show({
      id: 'budget_ballot_vote:ballot2025:hex:ab',
      type: 'budget_ballot_vote',
      ...at,
      ballot: {
        id: 'ballot2025',
        title: '2025 Cardano Budget',
        href: cycleHref,
        voted: 142,
        total: 194,
      },
    });
    expect(screen.getByText('Intersect budget ballot')).toBeVisible();
    expect(
      screen.getByRole('link', { name: '2025 Cardano Budget' }),
    ).toHaveAttribute('href', cycleHref);
    expect(screen.getByText('Voted on 142 of 194 proposals')).toBeVisible();
    // Nothing is read until the entry is expanded.
    expect(axios.get).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole('button', { name: 'Show 142 proposal votes' }),
    );
    expect(
      await screen.findByRole('link', { name: 'A budget proposal' }),
    ).toHaveAttribute(
      'href',
      `/cardano-governance-proposals/${'c'.repeat(24)}`,
    );
    expect(axios.get).toHaveBeenCalledWith(
      '/dreps/drep-test/budget-ballot-votes',
      expect.anything(),
    );
    await expectNoAxeViolations(container);
  });
  test('shows treasury donations as chain activity with an exact amount and a transaction link', async () => {
    const { container } = show({
      id: 'treasury_donation:test',
      type: 'treasury_donation',
      txHash: 'ab'.repeat(32),
      donationLovelace: '1234567',
      ...at,
    });
    expect(
      screen.getByRole('heading', { name: 'Treasury donation' }),
    ).toBeVisible();
    expect(screen.getByText('Cardano chain')).toBeVisible();
    expect(screen.getByRole('img', { name: /1\.234567/ })).toBeVisible();
    expect(
      screen.getByRole('link', { name: /Treasury donation/ }),
    ).toHaveAttribute('href', expect.stringContaining('ab'.repeat(32)));
    await expectNoAxeViolations(container);
  });
  const movement = (treasury: Partial<TimelineApiEntry['treasury']>) => ({
    id: 'treasury_movement:paid:test',
    type: 'treasury_movement',
    ...at,
    treasury: {
      event: 'paid' as const,
      txHash: 'cd'.repeat(32),
      amounts: [{ asset: 'ADA', amount: '190000' }],
      sources: [{ name: 'Ledger maintenance', actions: [] }],
      ...treasury,
    },
  });
  test('a treasury payout shows its milestones, amount, project, action and transaction', async () => {
    const action = `${'ef'.repeat(32)}#3`;
    const { container } = show(
      movement({
        milestones: 6,
        sources: [{ name: 'Ledger maintenance', actions: [action] }],
      }),
    );
    expect(
      screen.getByRole('heading', { name: '6 milestones paid' }),
    ).toBeVisible();
    expect(screen.getByText('Cardano chain')).toBeVisible();
    expect(screen.getByText(/190,000|190K/)).toBeVisible();
    expect(screen.getByText('Ledger maintenance')).toHaveAttribute(
      'translate',
      'no',
    );
    expect(
      screen.getByRole('link', {
        name: 'View governance action for Ledger maintenance',
      }),
    ).toHaveAttribute(
      'href',
      `/cardano-governance-actions/${encodeURIComponent(action)}`,
    );
    expect(
      screen.getByRole('link', { name: /6 milestones paid/ }),
    ).toHaveAttribute('href', expect.stringContaining('cd'.repeat(32)));
    await expectNoAxeViolations(container);
  });
  test.each([
    ['paused', 'Milestone payments paused'],
    ['resumed', 'Milestone payments resumed'],
    ['returned', 'Returned to the Cardano treasury'],
    ['sent_out', 'Sent out directly'],
  ] as const)(
    'a treasury %s names its project without a link to an action',
    async (event, title) => {
      show(
        movement({
          event,
          amounts: [{ asset: 'USDM', amount: '18000' }],
          unknownTokens: 1,
          sources: [{ name: null, actions: [] }],
        }),
      );
      expect(screen.getByRole('heading', { name: title })).toBeVisible();
      expect(screen.getByText('Treasury contract')).toBeVisible();
      expect(screen.getByText(/USDM/)).toBeVisible();
      expect(screen.getByText('1 token we do not recognise')).toBeVisible();
      // Only the transaction.
      expect(screen.getAllByRole('link')).toHaveLength(1);
    },
  );
  test('a treasury item without figures says why, and never shows zero', () => {
    const { container } = show(
      movement({ amounts: null, unavailable: 'unbalanced' }),
    );
    expect(
      screen.getByRole('heading', { name: 'Milestones paid' }),
    ).toBeVisible();
    expect(screen.getByText('Not available')).toBeVisible();
    expect(screen.getByText(/does not balance/)).toBeVisible();
    expect(container.textContent).not.toMatch(/₳|\b0\b/);
  });
  test('actions that share a project are told apart', () => {
    show(
      movement({
        sources: [
          {
            name: 'Shared',
            actions: ['a', 'b'].map((c) => `${c.repeat(64)}#0`),
          },
        ],
      }),
    );
    expect(
      screen.getByRole('link', {
        name: 'View governance action 2 of 2 for Shared',
      }),
    ).toHaveTextContent('View governance action 2 of 2');
  });
  const transfer = (purpose: string | null) => ({
    id: 'treasury_before_governance:mir-treasury-374-transfer',
    type: 'treasury_before_governance',
    ...at,
    beforeGovernance: {
      event: 'transfer' as const,
      id: 'mir-treasury-374-transfer',
      epoch: 374,
      lovelace: '33901607403799',
      purpose,
      transactions: ['ab'.repeat(32)],
    },
  });
  test('a transfer from before governance says so, and links to its page and transaction', async () => {
    const { container } = show(transfer(null));
    expect(
      screen.getByRole('heading', { name: 'Treasury transfer, epoch 374' }),
    ).toBeVisible();
    expect(screen.getByText('Cardano chain')).toBeVisible();
    expect(screen.getByText('Payment before governance')).toBeVisible();
    expect(screen.getByText('Purpose not confirmed')).toBeVisible();
    expect(
      screen.getByText('Approved by genesis keys, no governance vote'),
    ).toBeVisible();
    expect(screen.getByRole('img', { name: /33,901,607/ })).toBeVisible();
    expect(
      screen.getByRole('link', {
        name: 'View payment: Treasury transfer, epoch 374',
      }),
    ).toHaveAttribute(
      'href',
      '/cardano-governance-proposals/mir-treasury-374-transfer',
    );
    expect(
      screen.getByRole('link', { name: /^View transaction: Treasury/ }),
    ).toHaveAttribute('href', expect.stringContaining('ab'.repeat(32)));
    await expectNoAxeViolations(container);
  });
  test('a confirmed purpose is the title of a transfer', () => {
    show(transfer('Project Catalyst Fund 9'));
    expect(
      screen.getByRole('heading', { name: 'Project Catalyst Fund 9' }),
    ).toBeVisible();
    expect(screen.queryByText('Purpose not confirmed')).toBeNull();
  });
  test('the end of MIR certificates explains them and links to the payments', async () => {
    const { container } = show({
      id: 'treasury_before_governance:mir-certificates-ended',
      type: 'treasury_before_governance',
      ...at,
      beforeGovernance: { event: 'certificates_ended' },
    });
    expect(
      screen.getByRole('heading', { name: 'End of MIR certificates' }),
    ).toBeVisible();
    expect(screen.getByText(/Move Instantaneous Rewards/)).toBeVisible();
    // It is no payment.
    expect(screen.queryByText('Payment before governance')).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Treasury payments before governance' }),
    ).toHaveAttribute('href', '/analytics/treasury-before-governance');
    await expectNoAxeViolations(container);
  });
  test('notes are non-chain h4 previews with audience and contextual destination, never interpreted as HTML', async () => {
    const { container } = show({
      id: 'note-42',
      type: 'note',
      ...at,
      title: 'My note',
      preview: '<script>bad</script>',
      visibility: 'delegators',
    });
    expect(
      screen.getByText('Note · written by the DRep, not on chain'),
    ).toBeVisible();
    expect(
      screen.getByRole('heading', { level: 4, name: 'My note' }),
    ).toBeVisible();
    expect(screen.getByText('Delegators only')).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'Read note: My note' }),
    ).toHaveAttribute('href', '/dreps/drep-test/notes/42');
    expect(container.querySelector('script')).toBeNull();
    await expectNoAxeViolations(container);
  });
  test('a site-wide note link names the author as well as the original title', () => {
    show(
      { id: 'note-42', type: 'note', title: 'My note', ...at },
      { drep: { id: 'drep-test', name: 'Ada Lovelace' } },
    );
    expect(
      screen.getByRole('link', { name: 'Read note: My note by Ada Lovelace' }),
    ).toHaveAttribute('href', '/dreps/drep-test/notes/42');
  });
  test('a note link by an unnamed DRep keeps the title-only label', () => {
    show(
      { id: 'note-42', type: 'note', title: 'My note', ...at },
      { drep: { id: 'drep-test', name: '  ' } },
    );
    expect(
      screen.getByRole('link', { name: 'Read note: My note' }),
    ).toHaveAttribute('href', '/dreps/drep-test/notes/42');
  });
  test.each(['everyone', 'myself'])(
    'audience %s is explicit only when restricted',
    (visibility) => {
      show({ id: 'note-1', type: 'note', title: 'A note', visibility, ...at });
      expect(!!screen.queryByText('Only you')).toBe(visibility === 'myself');
      expect(screen.queryByText('Delegators only')).toBeNull();
    },
  );
  test('vote titles are h4 and both action links carry their subject', () => {
    show({
      id: 'vote-1',
      type: 'voting_activity',
      vote: 'Yes',
      gov_action_proposal_id: 'a'.repeat(64) + '#0',
      proposal: { title: 'Fund the node', txHash: 'a'.repeat(64) },
      ...at,
    });
    expect(
      screen.getByRole('heading', { level: 4, name: 'Fund the node' }),
    ).toBeVisible();
    expect(
      screen.getByRole('link', { name: /Rationale and tally: Fund the node/ }),
    ).toBeVisible();
    const actionLink = screen.getByRole('link', {
      name: /View the action: Fund the node/,
    });
    expect(actionLink).toBeVisible();
    // The subject belongs to the accessible name only; the heading already shows it.
    expect(actionLink).not.toHaveTextContent('Fund the node');
    expect(
      screen.getByRole('link', { name: /Rationale and tally: Fund the node/ }),
    ).toHaveTextContent(/^Rationale and tally$/);
  });
  test('profile origins distinguish chain retirement from a site claim', () => {
    const view = show({
      id: 'retired',
      type: 'retirement',
      txHash: 'a'.repeat(64),
      ...at,
    });
    expect(screen.getByText('Retired as a DRep')).toBeVisible();
    expect(
      screen.getByRole('link', { name: /View transaction: Retired/ }),
    ).toHaveAttribute('href', expect.stringContaining('a'.repeat(64)));
    view.unmount();
    show({ id: 'claim', type: 'profile_claim', txHash: 'a'.repeat(64), ...at });
    expect(
      screen.getByText('Profile · 1694.io record, not on chain'),
    ).toBeVisible();
    expect(screen.queryByRole('link')).toBeNull();
  });
  test('unknown delegation history is not first/stopped, known history names the profile', () => {
    const view = show({
      id: 'join',
      type: 'delegation',
      stake_address: 'stake_test123',
      total_stake: '12000000000',
      from: { kind: 'unknown' },
      ...at,
    });
    expect(screen.queryByText('First delegation')).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Voter page: stake_test123' }),
    ).toHaveAttribute('href', '/voters/stake_test123');
    view.unmount();
    show({
      id: 'join2',
      type: 'delegation',
      from: { kind: 'drep', id: 'drep-grace', name: 'Grace Hopper' },
      ...at,
    });
    expect(screen.getByText('Came from')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Grace Hopper' })).toHaveAttribute(
      'href',
      '/dreps/drep-grace/timeline',
    );
  });
  test('stake changes use the canonical signed delta and stake-after, not the current balance', () => {
    show({
      id: 'change',
      type: 'stake_change',
      stake_address: 'stake_test123',
      deltaLovelace: '-1000000000',
      stakeAfterLovelace: '99000000000',
      total_stake: '99000000000',
      ...at,
    });
    expect(screen.getByText('Delegated stake decreased')).toBeVisible();
    expect(screen.getByText('Now')).toBeVisible();
    expect(screen.getByText(/^−₳/)).toBeVisible();
  });
  test('shared options add the DRep line and time without changing the entry origin', () => {
    const view = show({ id: 'join', type: 'delegation', ...at });
    expect(screen.queryByRole('link', { name: /View Ada/ })).toBeNull();
    expect(view.container.querySelectorAll('time')).toHaveLength(1);
    view.unmount();
    const next = show(
      { id: 'join', type: 'delegation', ...at },
      { drep: { id: 'drep-ada', name: 'Ada' }, showAllTimes: true },
    );
    expect(
      screen.getByRole('link', { name: 'View Ada (drep-ada)' }),
    ).toHaveAttribute('href', '/dreps/drep-ada/timeline');
    expect(next.container.querySelectorAll('time')).toHaveLength(2);
  });
  test('bundle opens ten rows in exact descending magnitude, paginates and restores focus on collapse', () => {
    const items = Array.from({ length: 14 }, (_, i) => ({
      id: `join-${i}`,
      type: i % 2 ? 'undelegation' : 'delegation',
      total_stake: String((i + 1) * 1000000000),
      stake_address: `stake${i}`,
      from: { kind: 'unknown' as const },
      ...at,
    }));
    renderUi(
      <TimelineDelegationBundle
        entry={{
          id: 'bundle',
          type: 'bundled_delegations',
          count: 14,
          joinedCount: 7,
          leftCount: 7,
          netLovelace: null,
          items,
        }}
      />,
    );
    const trigger = screen.getByRole('button', { name: 'Show all 14' });
    trigger.focus();
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).toHaveFocus();
    const list = document.getElementById(
      trigger.getAttribute('aria-controls')!,
    )!;
    expect(list.children).toHaveLength(10);
    expect(list.firstElementChild).toHaveTextContent('stake13');
    fireEvent.click(screen.getByRole('button', { name: 'Show 4 more' }));
    expect(list.children).toHaveLength(14);
    const fewer = screen.getByRole('button', { name: 'Show fewer' });
    fewer.focus();
    fireEvent.click(fewer);
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(list).not.toBeVisible();
    expect(screen.queryByText('Net voting power')).toBeNull();
  });
  test('epoch group counts bundle members, keeps current/date labels without optional count', () => {
    const epoch = {
      epochNo: 590,
      startTime: '2026-11-01T00:00:00Z',
      endTime: '2026-11-06T00:00:00Z',
      items: [
        { id: 'a' },
        { id: 'b' },
        { id: 'n' },
        { id: 'bundle', type: 'bundled_delegations', count: 14 },
      ],
    };
    const view = renderUi(
      <TimelineEpochGroup epoch={epoch} chainEpoch={590}>
        <li>Entries</li>
      </TimelineEpochGroup>,
    );
    expect(
      screen.getByRole('heading', { name: 'Epoch 590', level: 3 }),
    ).toBeVisible();
    expect(screen.getByText('17 events')).toBeVisible();
    view.unmount();
    renderUi(
      <TimelineEpochGroup epoch={epoch} chainEpoch={590} showCount={false}>
        <li>Entries</li>
      </TimelineEpochGroup>,
    );
    expect(screen.getByText('Current epoch')).toBeVisible();
    expect(screen.queryByText('17 events')).toBeNull();
  });
  test('bundle and figures net amounts use the same typographic sign as single entries', () => {
    const view = renderUi(
      <TimelineDelegationBundle
        entry={{
          id: 'bundle-net',
          type: 'bundled_delegations',
          count: 1,
          joinedCount: 0,
          leftCount: 1,
          netLovelace: '-2000000',
          items: [],
        }}
      />,
    );
    const net = screen.getByText(/Net voting power/);
    expect(net.textContent).toContain('\u2212');
    expect(net.textContent).not.toMatch(/-\d|\+/);
    view.unmount();
    renderUi(
      <TimelineDelegationBundle
        entry={{
          id: 'bundle-gain',
          type: 'bundled_delegations',
          count: 1,
          joinedCount: 1,
          leftCount: 0,
          netLovelace: '3000000',
          items: [],
        }}
      />,
    );
    expect(screen.getByText(/Net voting power/).textContent).toContain('+');
  });
  test('an arriving entry carries its source for motion, and is otherwise unmarked', () => {
    const entry = { id: 'chain-registration-a', type: 'registration', ...at };
    const { container, unmount } = show(entry, { arrival: 'chain' });
    expect(
      container.querySelector('[data-entry-id="chain-registration-a"]'),
    ).toHaveAttribute('data-timeline-arrival', 'chain');
    unmount();
    const still = show(entry);
    expect(
      still.container.querySelector('[data-entry-id="chain-registration-a"]'),
    ).not.toHaveAttribute('data-timeline-arrival');
  });
});
