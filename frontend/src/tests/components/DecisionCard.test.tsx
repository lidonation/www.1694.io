import { bech32 } from 'bech32';
import { test, expect, vi } from 'vitest';
import { screen, fireEvent, within } from '@testing-library/react';
import { createAgent } from '@ui-sdk/react/agent';
import { renderUi, expectNoAxeViolations } from './ui/helpers';
import { shortenDRepId } from '@/lib/drepListIdentity';
import { DecisionCard } from '@/components/proposals/DecisionCard';
import type { ProposalPollTally } from '@/hooks/useProposalPollTally';

const handleControl = vi.hoisted(() => ({ value: null as string | null }));
vi.mock('@/hooks/useVisibleAdaHandle', () => ({
  useVisibleAdaHandle: (id: string | null) => ({
    ref: () => {},
    result: id && handleControl.value ? { handle: handleControl.value } : null,
    status: 'settled',
  }),
}));
const group = {
  name: 'Intersect',
  mechanism: { kind: 'drep-poll', title: 'DRep poll' },
};
const side = {
  count: 7,
  powerAda: '12.500001',
  sharePercent: '62.5000',
  unknownPowerCount: 2,
};
const tally: ProposalPollTally = {
  proposalId: '20',
  pollId: '4',
  state: 'live',
  snapshot: null,
  shareBasis: 'known_power',
  totalPowerAda: '20.000001',
  yes: side,
  no: { ...side, count: 3, powerAda: '7.5', sharePercent: '12.5000' },
  responders: [
    {
      id: 'a',
      drepId: 'drep-alice',
      vote: true,
      createdAt: null,
      powerAda: '8',
      sharePercent: '10',
    },
  ],
};
test.each([
  'committee',
  'dao-member-vote',
  'operating-group',
  'none-published',
  'unknown',
])('%s renders text from its record, never a poll', (kind) => {
  renderUi(
    <DecisionCard
      group={{
        name: 'Fixture',
        mechanism: {
          kind,
          title: 'Fixture decision',
          how: 'Recorded process',
          passed: 'Recorded threshold',
        },
      }}
      poll={{ status: 'ready', tally }}
    />,
  );
  expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
    'Fixture decision',
  );
  expect(screen.getByText('Recorded process')).toBeInTheDocument();
  expect(screen.getByText('Recorded threshold')).toBeInTheDocument();
  expect(screen.queryByText(/See each DRep/)).not.toBeInTheDocument();
  expect(screen.queryByTestId('poll-bar')).not.toBeInTheDocument();
});
test('missing mechanism is a nonempty statement', () => {
  renderUi(<DecisionCard group={{ name: 'New group' }} />);
  expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
    'How this group decides',
  );
  expect(screen.getByText(/has not published how/)).toBeInTheDocument();
});
test('live displays unnormalized API values, not counters or an invented final', () => {
  const { container } = renderUi(
    <DecisionCard group={group} poll={{ status: 'ready', tally }} />,
  );
  expect(container.textContent).toContain('62.5000%');
  expect(container.textContent).toContain('12.5000%');
  expect(container.textContent).not.toMatch(/final/i);
  const results = screen.getByRole('region', { name: 'Poll result' });
  expect(results).toHaveAttribute('data-table-scroll');
  expect(results).toHaveAttribute('tabindex', '0');
  expect(results.querySelector(':scope > table > thead')).toBeInTheDocument();
  expect(results).not.toContainElement(
    screen.getByText(/Shares are by voting power/),
  );
  expect(
    screen.getByTestId('poll-bar').querySelector('[data-side="no"]'),
  ).toHaveAttribute('width', '12.5000');
  expect(screen.getAllByRole('img', { name: /12\.500001/ })).not.toHaveLength(
    0,
  );
});
test('pending hides all shares and powers even if upstream accidentally supplies them', () => {
  const { container } = renderUi(
    <DecisionCard
      group={group}
      poll={{ status: 'ready', tally: { ...tally, state: 'pending' } }}
    />,
  );
  expect(container.textContent).toContain('Closed · result pending');
  expect(container.textContent).toContain('10 DReps');
  expect(container.textContent).not.toContain('%');
  expect(screen.queryByTestId('poll-bar')).not.toBeInTheDocument();
});
test('final names the stored snapshot', () => {
  renderUi(
    <DecisionCard
      group={group}
      poll={{
        status: 'ready',
        tally: { ...tally, state: 'final', snapshot: 'close-600' },
      }}
    />,
  );
  expect(screen.getByText('Closed · final result')).toBeInTheDocument();
  expect(screen.getByText(/close-600/)).toBeInTheDocument();
});
test('unavailable has SDK retry; no poll is separate', () => {
  const retry = vi.fn();
  const agent = createAgent();
  const { unmount } = renderUi(
    <DecisionCard group={group} poll={{ status: 'failed', retry }} />,
  );
  expect(agent.snapshot().some((x) => x.label === 'Try again')).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(retry).toHaveBeenCalledOnce();
  unmount();
  renderUi(<DecisionCard group={group} poll={{ status: 'none' }} />);
  expect(
    screen.getByText('No DRep poll has been published for this proposal.'),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Try again' }),
  ).not.toBeInTheDocument();
});
test('API retained withdrawn rows are marked without changing totals; deleted rows are absent', () => {
  renderUi(
    <DecisionCard
      group={group}
      showResponses
      poll={{
        status: 'ready',
        tally: {
          ...tally,
          responders: [
            ...tally.responders,
            {
              ...tally.responders[0],
              id: 'b',
              drepId: 'drep-withdrawn',
              withdrawn: true,
              powerAda: null,
              sharePercent: null,
            },
          ],
        },
      }}
    />,
  );
  const table = screen.getByRole('list', { name: 'Responses by DRep' });
  expect(within(table).getByText('Withdrawn')).toBeInTheDocument();
  expect(within(table).getAllByText('drep-withdrawn').length).toBeGreaterThan(
    0,
  );
  expect(screen.queryByText('drep-deleted')).not.toBeInTheDocument();
  expect(screen.getByText(/10 DReps/)).toBeInTheDocument();
});
test('no tombstones are synthesized for absent responses', () => {
  renderUi(
    <DecisionCard
      group={group}
      showResponses
      poll={{ status: 'ready', tally }}
    />,
  );
  expect(screen.queryByText('Withdrawn')).not.toBeInTheDocument();
});
test('DAO figures retain source attribution and votes for an award are unpublished', () => {
  const figures = [
    ['voting_members', 38],
    ['requesting_members', 27],
    ['companies_funded', 20],
    ['participation_rate_pct', 83],
  ].map(([metric, value]) => ({
    metric: String(metric),
    value,
    sourceName: 'DAO report',
    url: 'https://example.com/report',
    readAt: '2026-11-19',
  }));
  renderUi(
    <DecisionCard
      group={{
        name: 'Builder DAO',
        mechanism: {
          kind: 'dao-member-vote',
          title: 'DAO member vote',
          how: 'One member, one vote.',
          passed: '51% of all members approve release of a round.',
        },
      }}
      figures={figures}
    />,
  );
  expect(screen.getByText('38')).toBeInTheDocument();
  expect(screen.getByText('83%')).toBeInTheDocument();
  expect(screen.getByText(/DAO’s own figures/)).toBeInTheDocument();
  expect(
    screen.getByRole('figure', { name: /Votes for this award/ }),
  ).toHaveTextContent('Not published');
});
test.each(['light', 'dark'])(
  'all poll states pass axe in %s theme',
  async (theme) => {
    for (const poll of [
      { status: 'loading' },
      { status: 'none' },
      { status: 'failed', retry: vi.fn() },
      ...['live', 'pending', 'final'].map((state) => ({
        status: 'ready',
        tally: {
          ...tally,
          state,
          snapshot: state === 'final' ? 'close-600' : null,
        },
      })),
    ] as const) {
      const { container, unmount } = renderUi(
        <div data-theme={theme}>
          <DecisionCard
            group={group}
            poll={poll as Parameters<typeof DecisionCard>[0]['poll']}
          />
        </div>,
      );
      await expectNoAxeViolations(container);
      unmount();
    }
  },
);

test('a closed Ekklesia ballot decides the proposal, labelled historical final, without a wallet link', () => {
  renderUi(
    <DecisionCard
      group={group}
      poll={{
        status: 'upstream',
        poll: {
          yesShare: 4.08,
          responses: 120,
          state: 'historical-final',
          certifiedAt: null,
        },
      }}
    />,
  );
  expect(screen.getByText('Historical final result')).toBeInTheDocument();
  expect(screen.getByText('120 responses')).toBeInTheDocument();
  expect(
    screen.getByText('Yes: 4% of Yes and No voting power'),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('link', { name: /wallet/i }),
  ).not.toBeInTheDocument();
});
test.each([
  'committee',
  'dao-member-vote',
  'operating-group',
  'none-published',
])('both themes pass axe for %s', async (kind) => {
  for (const theme of ['light', 'dark']) {
    const { container, unmount } = renderUi(
      <div data-theme={theme}>
        <DecisionCard
          group={{
            name: 'Fixture',
            mechanism: {
              kind,
              title: 'Fixture decision',
              how: 'Recorded process',
            },
          }}
        />
      </div>,
    );
    await expectNoAxeViolations(container);
    unmount();
  }
});

test('a single DRep is counted in the singular', () => {
  renderUi(
    <DecisionCard
      group={group}
      poll={{
        status: 'ready',
        tally: {
          ...tally,
          yes: { ...side, count: 1, unknownPowerCount: 1 },
          no: { ...side, count: 0, unknownPowerCount: 0 },
        },
      }}
    />,
  );
  expect(screen.getByText('1 DRep responded.')).toBeInTheDocument();
  expect(
    screen.getByText('1 DRep has unknown voting power.'),
  ).toBeInTheDocument();
});
test('a failed result is announced as an alert', () => {
  renderUi(
    <DecisionCard group={group} poll={{ status: 'failed', retry: vi.fn() }} />,
  );
  expect(screen.getByRole('alert')).toHaveTextContent(
    'The poll result could not be loaded.',
  );
});
test('numeric DAO figures use locale number formatting', () => {
  renderUi(
    <DecisionCard
      group={{
        name: 'Builder DAO',
        mechanism: { kind: 'dao-member-vote', title: 'DAO member vote' },
      }}
      figures={[
        {
          metric: 'voting_members',
          value: 1234,
          sourceName: 'DAO report',
          url: 'https://example.com/report',
          readAt: '2026-11-19',
        },
      ]}
    />,
  );
  expect(screen.getByText('1,234')).toBeInTheDocument();
});

test('poll responder keeps its underlying ID visible beside its handle', () => {
  handleControl.value = 'ada@drep';
  const id = bech32.encode(
    'drep',
    bech32.toWords(new Uint8Array(28).fill(1)),
    200,
  );
  const validTally = {
    ...tally,
    responders: [{ ...tally.responders[0], drepId: id }],
  };
  const view = renderUi(
    <DecisionCard
      group={group}
      poll={{ status: 'ready', tally: validTally }}
      showResponses
    />,
  );
  expect(screen.getByText('ADA Handle $ada@drep')).toBeInTheDocument();
  // The ID stays as the profile link and its copy control.
  expect(
    screen.getByRole('link', { name: new RegExp(shortenDRepId(id)) }),
  ).toBeInTheDocument();
  view.unmount();
  handleControl.value = null;
});
