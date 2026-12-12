import {
  act,
  fireEvent,
  screen,
  within,
  waitFor,
} from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import { ImpactComposition } from '@/components/voters/ImpactTab';
import { renderUi, expectNoAxeViolations } from '../components/ui/helpers';
import {
  impactPage,
  IMPACT_ADDRESS,
  OTHER_DREP,
  impactPeriod,
  impactRow,
} from '../fixtures/impact';
import { VOTES_DREP } from '../fixtures/votes';
import type { VoterGovActions } from '../../../types/api';
const nav = vi.hoisted(() => ({ params: '', push: vi.fn() }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(nav.params),
  usePathname: () => `/en/voters/address/impact`,
  useRouter: () => ({ push: nav.push }),
}));
vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => (
    <a {...props}>{children}</a>
  ),
}));
vi.mock('@/context/globalContext', () => ({
  useWallet: () => ({ latestEpoch: 600 }),
}));
const retry = vi.fn();
const agent = createAgent();
function show(data: VoterGovActions | undefined = impactPage(), extra = {}) {
  return renderUi(
    <ImpactComposition
      data={data}
      busy={false}
      error={false}
      retry={retry}
      ownPage={false}
      {...extra}
    />,
  );
}
beforeEach(() => {
  nav.params = '';
  vi.clearAllMocks();
});
test('own-page heading and row/action count; filter precedes aligned columns and source labels', async () => {
  const { container } = show(impactPage(), { ownPage: true });
  expect(
    screen.getByRole('heading', { name: 'Votes your delegation counted in' }),
  ).toBeVisible();
  expect(
    screen.getByText('37 votes on 36 governance actions · 2 DReps'),
  ).toBeVisible();
  const filter = screen.getByRole('combobox', { name: 'DRep' });
  const type = screen.getByRole('region', { name: 'Votes by type of action' });
  expect(
    filter.compareDocumentPosition(type) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    container.querySelector('[data-impact-side]')?.firstElementChild,
  ).toHaveAccessibleName('By DRep');
  expect(screen.getByText('Titles')).toBeVisible();
  expect(screen.getByText('Delegation periods')).toBeVisible();
  await expectNoAxeViolations(container);
});
test('filter is named, agent-addressable and resets page while keeping unrelated parameters', async () => {
  nav.params = 'page=3&keep=yes';
  show();
  expect(
    agent
      .snapshot()
      .filter((x) => !x.offPage && x.component !== 'more')
      .every((x) => Boolean(x.label)),
  ).toBe(true);
  await act(async () => {
    const result = await agent.act({
      steps: [{ ref: 'DRep', action: 'setValue', args: [OTHER_DREP] }],
    });
    expect(result.ok, result.error?.message).toBe(true);
  });
  expect(nav.push).toHaveBeenCalledWith(
    `/en/voters/address/impact?keep=yes&drep=${OTHER_DREP}`,
    { scroll: false },
  );
});
test('filtered record keeps every DRep and the unfiltered counts', () => {
  nav.params = `drep=${VOTES_DREP}`;
  const record = impactPage(),
    data = impactPage();
  data.summary.byDrep = [data.summary.byDrep[0]];
  show(data, { record });
  expect(
    within(screen.getByRole('region', { name: 'By DRep' })).getByText(
      OTHER_DREP,
    ),
  ).toBeVisible();
  expect(screen.getByText('Current DRep')).toBeVisible();
});
test('seven aggregate rows show API numbers independent of the vote list, including zeros', () => {
  const data = impactPage();
  data.aggregates.byType![0] = {
    ...data.aggregates.byType![0],
    yes: 0,
    no: 0,
    abstain: 0,
    noVote: 0,
    total: 0,
  };
  show(data);
  const card = screen.getByRole('region', { name: 'Votes by type of action' });
  expect(within(card).getAllByRole('row')).toHaveLength(8);
  expect(
    within(card).getByRole('row', { name: /Hard fork/ }),
  ).toHaveTextContent('Yes:0');
  expect(
    within(card).getByRole('row', { name: /Committee update/ }),
  ).toHaveTextContent('No vote:1');
  expect(
    screen.getByText(/These totals count each governance action once/),
  ).toBeVisible();
});
test.each(['byType', 'treasury'] as const)(
  'null %s is unavailable, not zero; independent card and list survive',
  (key) => {
    const data = impactPage();
    data.aggregates[key] = null;
    show(data);
    const card = screen.getByRole('region', {
      name:
        key === 'byType'
          ? 'Votes by type of action'
          : 'Treasury withdrawals that passed',
    });
    expect(
      within(card).getByText(
        'Not available right now. This is not zero, and the list below is not affected.',
      ),
    ).toBeVisible();
    expect(card.querySelector('svg circle[pathLength]')).toBeNull();
    expect(screen.getByRole('article')).toBeVisible();
  },
);
test('treasury has exact amounts, singular counts, shares and the decided bubble, Escape restores focus', async () => {
  show();
  const card = screen.getByRole('region', {
    name: 'Treasury withdrawals that passed',
  });
  expect(within(card).getByText(/1 withdrawal/)).toBeVisible();
  expect(within(card).getByText(/16.67%/)).toBeVisible();
  const trigger = within(card).getByRole('button', {
    name: 'About treasury withdrawals that passed',
  });
  fireEvent.click(trigger);
  const dialog = await screen.findByRole('dialog', {
    name: 'What these amounts mean',
  });
  expect(dialog).toHaveTextContent(
    'Each amount is the sum of the treasury withdrawals that were enacted, each counted once under the DRep this address was delegated to when it was ratified.',
  );
  expect(dialog).toHaveTextContent(
    'The list shows every vote cast while delegated, so the two can differ.',
  );
  fireEvent.keyDown(dialog, { key: 'Escape' });
  await waitFor(() => expect(trigger).toHaveFocus());
});
test('cast card has real period and stable accessible rationale link, never an editor', () => {
  show();
  const card = screen.getByRole('article');
  expect(
    within(card).getByText('While delegated to Ada Lovelace · since epoch 571'),
  ).toBeVisible();
  const link = within(card).getByRole('link', {
    name: /Rationale on this DRep's Votes tab.*Ada Lovelace.*Governance action 1/,
  });
  expect(link.getAttribute('href')).toContain('?action=gov_action1');
  expect(screen.queryByText('Add rationale')).toBeNull();
});
test.each([
  ['always_abstain', 'counted_abstain', 'Counted as Abstain', 'info_action'],
  ['always_no_confidence', 'counted_yes', 'Counted as Yes', 'no_confidence'],
  ['always_no_confidence', 'counted_no', 'Counted as No', 'info_action'],
] as const)(
  'automatic %s / %s has no caster, date or rationale and no aggregate cards',
  (kind, vote, label, type) => {
    const data = impactPage();
    const row = impactRow();
    row.row_kind = 'counted';
    row.vote = vote;
    row.view = null;
    row.time_voted = null;
    row.governance_type = type;
    row.delegation_period = impactPeriod({
      kind,
      drep_id: `drep_${kind}`,
      drep_name: null,
    });
    data.data = [row];
    data.current_delegation = {
      kind,
      drep_id: `drep_${kind}`,
      source: 'blockfrost',
    };
    data.periods.unshift(row.delegation_period);
    data.summary.byAutomatic = [{ kind, actions: 3, is_current: true }];
    show(data);
    const card = screen.getByRole('article');
    expect(within(card).getByText(label)).toBeVisible();
    expect(
      within(card).queryByRole('link', { name: 'Ada Lovelace' }),
    ).toBeNull();
    expect(within(card).queryByText(/Rationale on/)).toBeNull();
    expect(within(card).queryByText(/Date unknown/)).toBeNull();
    expect(within(card).getByText(/nobody cast this vote/)).toBeVisible();
    expect(
      screen.queryByRole('region', { name: 'Votes by type of action' }),
    ).toBeNull();
    expect(
      screen.queryByRole('region', {
        name: 'Treasury withdrawals that passed',
      }),
    ).toBeNull();
  },
);
test('automatic-only hides filter and By DRep, count names automatic option', () => {
  const data = impactPage();
  data.current_delegation.kind = 'always_abstain';
  data.periods = [impactPeriod({ kind: 'always_abstain' })];
  data.summary.byDrep = [];
  data.summary.dreps = 0;
  data.summary.byAutomatic = [
    { kind: 'always_abstain', actions: 36, is_current: true },
  ];
  show(data);
  expect(screen.queryByRole('combobox')).toBeNull();
  expect(screen.queryByRole('region', { name: 'By DRep' })).toBeNull();
  expect(
    screen.getByText(/36 governance actions · Always abstain/),
  ).toBeVisible();
});
test.each([
  ['never_delegated', 'This address has never delegated'],
  ['unknown', 'No delegation on record for this address'],
  ['delegated', 'No votes counted yet'],
] as const)('%s is its own empty state', (state, title) => {
  const data = impactPage();
  data.data = [];
  data.totalItems = 0;
  data.totalPages = 0;
  data.history.state = state;
  if (state === 'unknown') data.periods = [];
  show(data);
  expect(screen.getByRole('heading', { name: title })).toBeVisible();
});
test('unknown DRep is not silently discarded and recovery removes it', () => {
  nav.params = 'drep=unrecorded&page=3';
  show();
  expect(
    screen.getByRole('heading', {
      name: 'This DRep is not in this address’s record',
    }),
  ).toBeVisible();
  // Unfiltered totals must not sit beside a DRep the record does not hold.
  for (const name of [
    'Votes by type of action',
    'Treasury withdrawals that passed',
  ])
    expect(screen.queryByRole('region', { name })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Show all DReps' }));
  expect(nav.push).toHaveBeenCalledWith('/en/voters/address/impact', {
    scroll: false,
  });
});
test('page beyond end has first-page recovery retaining the selected DRep', () => {
  nav.params = `drep=${OTHER_DREP}&page=999`;
  const data = impactPage();
  data.data = [];
  show(data);
  expect(
    screen.getByRole('heading', {
      name: 'This page is past the end of the record',
    }),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Go to the first page' }));
  expect(nav.push).toHaveBeenCalledWith(
    `/en/voters/address/impact?drep=${OTHER_DREP}`,
    { scroll: false },
  );
});
test('unconfirmed periods and missing metadata produce notices without dropping votes', () => {
  const data = impactPage();
  data.periods[0].usable = false;
  data.data[0].proposal.title = null;
  show(data);
  expect(screen.getAllByText('Dates unconfirmed').length).toBeGreaterThan(0);
  expect(screen.getByRole('article')).toBeVisible();
  expect(screen.getByText(/Some action titles/)).toBeVisible();
});
test('loading includes titled busy side cards and three placeholder votes, no figure', () => {
  show(undefined, { data: undefined, busy: true });
  for (const name of [
    'By DRep',
    'Votes by type of action',
    'Treasury withdrawals that passed',
  ])
    expect(screen.getByRole('region', { name })).toHaveAttribute(
      'aria-busy',
      'true',
    );
  expect(
    document.querySelectorAll('[data-impact-vote-placeholder]'),
  ).toHaveLength(3);
  expect(screen.getByText('Where this comes from')).toBeVisible();
  expect(screen.queryByText(/37 votes/)).toBeNull();
});
test('initial error has retry; retained error preserves content and offers Check again', () => {
  show(impactPage(), { error: true });
  expect(screen.getByRole('article')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
  expect(retry).toHaveBeenCalledOnce();
});
test('initial failed request is not an empty record', () => {
  show(undefined, { data: undefined, error: true });
  expect(
    screen.getByRole('heading', {
      name: 'We could not load the votes for this address',
    }),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(retry).toHaveBeenCalledOnce();
});
test('row/action count pluralises each figure on its own', () => {
  const data = impactPage();
  data.totalItems = 2;
  data.summary.actions = 1;
  show(data);
  expect(
    screen.getByText('2 votes on 1 governance action · 2 DReps'),
  ).toBeVisible();
});
test('empty treasury copy is true for the unfiltered record', () => {
  const data = impactPage();
  const treasury = data.aggregates.treasury!;
  treasury.total.count = 0;
  treasury.total.lovelace = '0';
  show(data);
  expect(
    screen.getByText(
      'No treasury withdrawal passed while this address was delegated.',
    ),
  ).toBeVisible();
});
test('history without stake deregistrations has its own caption, not the observed one', () => {
  const data = impactPage();
  data.history = {
    coverage: 'observed',
    reason: 'deregistrations_unavailable',
    state: 'delegated',
  };
  show(data);
  expect(
    screen.getByText(/A stake deregistration is not shown yet/),
  ).toBeVisible();
  expect(screen.queryByText(/Earlier delegations may be missing/)).toBeNull();
});
test('plain observed history keeps the observed caption', () => {
  const data = impactPage();
  data.history = {
    coverage: 'observed',
    reason: 'historical_coverage_unverified',
    state: 'delegated',
  };
  show(data);
  expect(screen.getByText(/Earlier delegations may be missing/)).toBeVisible();
});
