import { handles } from '../utils/visibleHandleMock';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { WhoVotedCard } from '@/components/governance/WhoVotedCard';
import { whoVotedViewSetting } from '@/lib/settings/definitions';
import { settings } from '@/lib/settings/service';
import { canonicalGovernanceActionId } from '@/lib/governanceActionId';
import { shortenDRepId } from '@/lib/drepListIdentity';
import type { GovernanceActionVoters, WhoVotedRead } from '@/lib/actionVoters';
import type { GovernanceActionVote } from '@/services/requests/governanceActions.contract';
import { stubContentHeight } from '../utils/contentHeight';
import { expectNoAxeViolations, renderUi } from './ui/helpers';

vi.mock('@/hooks/useGetVoteRationale', () => ({
  useGetVoteRationale: () => ({
    metadata: { body: { comment: 'Because it helps.' } },
    isMetadataLoading: false,
    metadataError: null,
    retry: () => {},
  }),
}));
const navigation = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  useRouter: () => navigation,
  usePathname: () => '/en/cardano-governance-actions',
}));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  settings.set(whoVotedViewSetting, whoVotedViewSetting.fallback);
});

const actionId = canonicalGovernanceActionId('ab'.repeat(32))!;
const drepId = (n: number) => `drep1${String(n).repeat(54)}`.slice(0, 58);
const vote = (
  voterId: string,
  changes: Partial<GovernanceActionVote> = {},
): GovernanceActionVote => ({
  voterId,
  name: null,
  ticker: null,
  isScript: null,
  vote: 'yes',
  votingPowerLovelace: null,
  powerEpoch: null,
  powerSource: null,
  epoch: 643,
  date: '2026-11-20T00:00:00Z',
  txHash: null,
  rationale: null,
  replacedVote: null,
  ...changes,
});
const dreps: GovernanceActionVoters = {
  body: 'dreps',
  cast: 207,
  rows: [
    vote(drepId(1), { name: 'Alice', votingPowerLovelace: '90000000000000' }),
    vote(drepId(2), {
      name: 'Bob',
      vote: 'no',
      votingPowerLovelace: '70000000000000',
    }),
    vote(drepId(3), { votingPowerLovelace: '50000000000000' }),
    vote(drepId(4), {
      name: 'Dana',
      vote: 'abstain',
      votingPowerLovelace: '30000000000000',
    }),
    vote(drepId(5), { name: 'Eve', votingPowerLovelace: '10000000000000' }),
  ],
};
const committee: GovernanceActionVoters = {
  body: 'committee',
  cast: 6,
  rows: [1, 2, 3, 4, 5, 6].map((n) =>
    vote(`cc_cold1member${n}`, { name: `Member ${n}` }),
  ),
};
const pools: GovernanceActionVoters = {
  body: 'pools',
  cast: 563,
  rows: [
    vote('pool1named', { name: 'Lovelace Pool', votingPowerLovelace: '5' }),
    vote('pool1unnamed', { votingPowerLovelace: '4' }),
  ],
};
const ok = (...bodies: GovernanceActionVoters[]): WhoVotedRead => ({
  kind: 'ok',
  bodies,
});
const view = (read: WhoVotedRead) =>
  renderUi(<WhoVotedCard actionId={actionId} read={read} />);
// A tab repeats its label, hidden, to reserve the width of the bold one.
const tabs = () =>
  screen.queryAllByRole('tab').map((tab) => tab.firstElementChild?.textContent);
const table = () => within(screen.getByRole('table'));
const voterNames = () =>
  table()
    .getAllByRole('row')
    .slice(1)
    .map(
      (row) =>
        within(row).getAllByRole('cell')[0].querySelector('[data-voter]')
          ?.firstElementChild?.textContent,
    );
function chooseTab(name: string) {
  act(() => screen.getByRole('tab', { name }).click());
}

test('an action DReps and the committee vote on has their two tabs with counts, a hard fork three', () => {
  const { unmount } = view(ok(dreps, committee));
  expect(screen.getByRole('region', { name: 'Who voted' })).toBeInTheDocument();
  expect(
    screen.getByRole('heading', { level: 2, name: 'Who voted' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('tablist', { name: 'Voting body' })).toBeVisible();
  expect(tabs()).toEqual(['DReps (207)', 'Constitutional committee (6)']);
  unmount();
  view(ok(dreps, pools, committee));
  expect(tabs()).toEqual([
    'DReps (207)',
    'Stake pools (563)',
    'Constitutional committee (6)',
  ]);
});

test('DReps and committee list recent votes, with power only for DReps', () => {
  view(ok(dreps, committee));
  expect(screen.getByRole('tab', { name: 'DReps (207)' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  expect(screen.getByText('Most recent votes first.')).toBeInTheDocument();
  expect(voterNames()).toEqual([
    'Alice',
    'Bob',
    'No name provided',
    'Dana',
    'Eve',
  ]);
  expect(
    table()
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent),
  ).toEqual(['Voter', 'Vote', 'Voting power', 'Voted']);
  const first = within(table().getAllByRole('row')[1]);
  expect(first.getByText('Yes')).toBeInTheDocument();
  expect(first.getByText('₳ 90,000,000.00')).toBeInTheDocument();
  expect(first.getByText('Epoch 643')).toBeInTheDocument();
  expect(within(table().getAllByRole('row')[2]).getByText('No')).toBeVisible();
  expect(
    within(table().getAllByRole('row')[4]).getByText('Abstain'),
  ).toBeVisible();

  chooseTab('Constitutional committee (6)');
  expect(screen.getByText('Most recent votes first.')).toBeInTheDocument();
  expect(voterNames()).toHaveLength(6);
  expect(
    table()
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent),
  ).toEqual(['Member', 'Vote', 'Voted']);
  expect(table().queryByText('Did not vote')).toBeNull();
});

test('all 50 preview rows appear before the full votes link', () => {
  const rows = Array.from({ length: 50 }, (_, index) =>
    vote(`pool1-${index}`, {
      name: `Pool ${index + 1}`,
      date: new Date(Date.UTC(2026, 10, 20, 0, -index)).toISOString(),
      votingPowerLovelace: String(index + 1),
    }),
  );
  view(ok({ ...pools, rows }));
  expect(voterNames()).toEqual(rows.map(({ name }) => name));
  const link = screen.getByRole('link', { name: 'View all 563 votes' });
  const lastRow = table().getAllByRole('row').at(-1)!;
  expect(
    lastRow.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});

test('below 768 px each voter is a card with the name first, then labelled facts', () => {
  view(ok(dreps, committee));
  const cards = within(
    screen.getByRole('list', { name: 'DReps and how they voted' }),
  ).getAllByRole('listitem');
  expect(cards).toHaveLength(5);
  const first = within(cards[0]);
  expect(first.getByRole('link', { name: 'Alice' })).toBeInTheDocument();
  expect(first.getAllByRole('term').map((term) => term.textContent)).toEqual([
    'Vote',
    'Voting power',
    'Voted',
  ]);
  expect(
    first
      .getAllByRole('definition')
      .map((value) => value.textContent?.replace(/\s/g, ' ')),
  ).toEqual(['Yes', '₳ 90,000,000.00', 'Epoch 643']);
  chooseTab('Constitutional committee (6)');
  const member = within(
    within(
      screen.getByRole('list', {
        name: 'Committee members and how they voted',
      }),
    ).getAllByRole('listitem')[5],
  );
  expect(member.getAllByRole('term').map((term) => term.textContent)).toEqual([
    'Vote',
    'Voted',
  ]);
  expect(member.getByText('Yes')).toBeInTheDocument();
});

test('a DRep name links to the profile; pools and committee members are plain text; missing names say so', () => {
  view(ok(dreps, pools, committee));
  const alice = table().getByRole('link', { name: 'Alice' });
  expect(alice).toHaveAttribute('href', `/en/dreps/${drepId(1)}/timeline`);
  // A link differs from the plain names by more than its colour.
  expect(alice).toHaveClass('underline');
  const unnamed = table().getByText('No name provided');
  expect(unnamed).toHaveClass('text-text-secondary');
  expect(unnamed.closest('a')).toBeNull();
  expect(table().getAllByRole('link')).toHaveLength(4);

  chooseTab('Stake pools (563)');
  expect(voterNames()).toEqual(['Lovelace Pool', 'Unnamed pool']);
  expect(table().queryAllByRole('link')).toHaveLength(0);
  expect(table().getByText('Unnamed pool')).toHaveClass('text-text-secondary');

  chooseTab('Constitutional committee (6)');
  expect(table().getByText('Member 1')).toBeInTheDocument();
  expect(table().queryAllByRole('link')).toHaveLength(0);
});

test('a DRep handle sits beside the published name, replaces "No name provided" when unnamed, and pools keep their fallback', () => {
  handles.lookup.mockImplementation((id) =>
    id === drepId(1) ? '$alice' : id === drepId(3) ? '$carol' : undefined,
  );
  view(ok(dreps, pools, committee));
  const alice = table().getByRole('link', { name: 'Alice' });
  // The chip follows the name; it is not part of the profile link.
  expect(alice.parentElement).toHaveTextContent('Alice' + 'ADA Handle $alice');
  expect(alice).not.toHaveTextContent('$alice');
  // Unnamed DRep with a handle: the chip stands in for "No name provided".
  // It keeps the fallback's box (hidden) so the row does not change height.
  const hidden = table().getByText('No name provided');
  expect(hidden).toHaveClass('invisible');
  expect(hidden).toHaveAttribute('aria-hidden', 'true');
  const carolRow = table().getByText('ADA Handle $carol').closest('tr')!;
  // The real ID and its copy control remain visible.
  expect(
    within(carolRow).getByRole('button', {
      name: `Copy the ID of ${shortenDRepId(drepId(3))}`,
    }),
  ).toBeInTheDocument();
  // A failed or empty lookup keeps the current fallback.
  handles.lookup.mockReturnValue(undefined);
  chooseTab('Stake pools (563)');
  expect(table().getByText('Unnamed pool')).toHaveClass('text-text-secondary');
  expect(table().queryByText(/ADA Handle/)).toBeNull();
  expect(
    handles.lookup.mock.calls.every(
      ([id]) => id === null || id?.startsWith('drep1'),
    ),
  ).toBe(true);
});

test('a DRep without a name or a usable handle keeps "No name provided"', () => {
  handles.lookup.mockReturnValue(undefined);
  view(ok(dreps));
  expect(table().getByText('No name provided')).toHaveClass(
    'text-text-secondary',
  );
  expect(table().queryByText(/ADA Handle/)).toBeNull();
});

test('a pool known only by its ticker shows the ticker, and a nameless member shows the ID alone', () => {
  view(
    ok(
      {
        ...pools,
        rows: [
          vote('pool1ticker', { ticker: 'ADA', votingPowerLovelace: '1' }),
        ],
      },
      { ...committee, rows: [vote('cc_cold1nameless')] },
    ),
  );
  expect(voterNames()).toEqual(['ADA']);
  chooseTab('Constitutional committee (6)');
  const cell = within(table().getAllByRole('row')[1]).getAllByRole('cell')[0];
  expect(cell).toHaveTextContent(/^cc_cold1nameless/);
  expect(
    within(cell).getByRole('button', {
      name: 'Copy the ID of cc_cold1nameless',
    }),
  ).toBeInTheDocument();
});

test('the copy button copies the whole voter ID behind the short one', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  view(ok(dreps));
  const row = within(table().getAllByRole('row')[1]);
  expect(row.getByText(shortenDRepId(drepId(1)))).toHaveTextContent(
    /^drep1\d{8}…\d{5}$/,
  );
  fireEvent.click(row.getByRole('button', { name: 'Copy the ID of Alice' }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(drepId(1)));
  expect(await row.findByText('ID copied')).toBeInTheDocument();
});

test('"View all" counts every vote cast and carries the chosen body to the votes page', () => {
  view(ok(dreps, committee));
  const link = () => screen.getByRole('link', { name: 'View all 213 votes' });
  expect(link()).toHaveAttribute(
    'href',
    `/en/cardano-governance-actions/${actionId}/votes`,
  );
  chooseTab('Constitutional committee (6)');
  expect(link()).toHaveAttribute(
    'href',
    `/en/cardano-governance-actions/${actionId}/votes?body=committee`,
  );
});

test('with no votes there are no tabs and no link', () => {
  view(
    ok(
      { body: 'dreps', cast: 0, rows: [] },
      { body: 'committee', cast: 0, rows: [] },
    ),
  );
  expect(screen.getByText('No votes have been cast yet.')).toBeVisible();
  expect(
    screen.getByText(
      'When a DRep, a stake pool or a committee member votes, the vote is listed here.',
    ),
  ).toBeVisible();
  expect(screen.queryByRole('tablist')).toBeNull();
  expect(screen.queryByRole('combobox')).toBeNull();
  expect(screen.queryByRole('link')).toBeNull();
  expect(screen.queryByRole('table')).toBeNull();
});

test('an action with no known voting body has no card', () => {
  const { container } = view(ok());
  expect(container).toBeEmptyDOMElement();
});

test('a body with no votes says so, and a committee whose members are unknown is not called empty', () => {
  view(
    ok(
      { body: 'dreps', cast: 0, rows: [] },
      { body: 'committee', cast: null, rows: [] },
    ),
  );
  expect(tabs()).toEqual(['DReps (0)', 'Constitutional committee']);
  expect(screen.queryByText('No votes have been cast yet.')).toBeNull();
  expect(screen.getByText('No DRep has voted yet.')).toBeVisible();
  expect(screen.queryByRole('link')).toBeNull();
  chooseTab('Constitutional committee');
  expect(
    screen.getByText(
      'The members of the committee for this action are not known yet, so their votes cannot be listed.',
    ),
  ).toBeVisible();
});

test('below 768 px the bodies are one select button, and choosing an option changes the rows', async () => {
  view(ok(dreps, pools, committee));
  const select = screen.getByRole('combobox', { name: /^Voting body/ });
  expect(select.closest('.md\\:hidden')).not.toBeNull();
  expect(screen.getByRole('tablist')).toHaveClass('hidden', 'md:flex');
  expect(select).toHaveTextContent('Voting body: DReps (207)');
  select.focus();
  fireEvent.keyDown(select, { key: 'ArrowDown' });
  fireEvent.click(
    await screen.findByRole('option', { name: 'Stake pools (563)' }),
  );
  expect(voterNames()).toEqual(['Lovelace Pool', 'Unnamed pool']);
  expect(
    screen.getByRole('tab', { name: 'Stake pools (563)' }),
  ).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('link', { name: /View all/ })).toHaveAttribute(
    'href',
    expect.stringMatching(/\?body=pools$/),
  );
});

test('the tabs are operable by keyboard', () => {
  view(ok(dreps, pools, committee));
  act(() => screen.getByRole('tab', { name: 'DReps (207)' }).focus());
  act(() => {
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
  });
  expect(screen.getByRole('tab', { name: 'Stake pools (563)' })).toHaveFocus();
  expect(voterNames()).toEqual(['Lovelace Pool', 'Unnamed pool']);
  act(() => {
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
  });
  expect(voterNames()).toHaveLength(6);
});

test('a failed read says so and offers to try again', () => {
  view({ kind: 'unavailable' });
  expect(
    screen.getByRole('heading', {
      level: 3,
      name: 'We could not load the votes',
    }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('tablist')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(navigation.refresh).toHaveBeenCalledOnce();
});

test.each(['light', 'dark'])(
  'the card has no automated accessibility violations in %s',
  async (theme) => {
    for (const read of [
      { kind: 'unavailable' } as const,
      ok({ body: 'dreps', cast: 0, rows: [] }),
    ]) {
      const { container, unmount } = renderUi(
        <div data-theme={theme}>
          <WhoVotedCard actionId={actionId} read={read} />
        </div>,
      );
      await expectNoAxeViolations(container);
      unmount();
    }
    const { container } = renderUi(
      <div data-theme={theme}>
        <WhoVotedCard actionId={actionId} read={ok(dreps, pools, committee)} />
      </div>,
    );
    await expectNoAxeViolations(container);
    chooseTab('Constitutional committee (6)');
    await expectNoAxeViolations(container);
  },
);

test('with DRep rationales the card is Who voted & rationales, listing them in submitted order', async () => {
  const rationale = (n: number) => ({
    url: `https://example.com/${n}.json`,
    hash: null,
  });
  const rows = Array.from({ length: 30 }, (_, i) =>
    vote(drepId((i % 9) + 1).slice(0, 57) + String(i % 10), {
      name: `DRep ${i + 1}`,
      rationale: rationale(i + 1),
    }),
  );
  const { container } = view({
    ...ok(dreps),
    rationales: { kind: 'ok', rows, truncated: false },
  } as WhoVotedRead);
  expect(
    screen.getByRole('heading', { level: 2, name: 'Who voted & rationales' }),
  ).toBeInTheDocument();
  expect(tabs()).toEqual(['Votes', 'Rationales (30)', 'DReps (207)']);
  chooseTab('Rationales (30)');
  expect(
    screen.getByText(
      '30 DRep rationales, in the order the votes were submitted.',
    ),
  ).toBeInTheDocument();
  const items = within(container.querySelector('ol')!).getAllByRole('listitem');
  expect(items).toHaveLength(24);
  expect(items[0]).toHaveTextContent('#1');
  expect(items[0]).toHaveTextContent('DRep 1');
  expect(items[23]).toHaveTextContent('DRep 24');
  await expectNoAxeViolations(container);
});

test('without a rationales read the card keeps its Who voted title and no view tabs', () => {
  view(ok(dreps));
  expect(
    screen.getByRole('heading', { level: 2, name: 'Who voted' }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: 'Votes' })).toBeNull();
});

test('a failed rationales read leaves the votes tab working', () => {
  view({ ...ok(dreps), rationales: { kind: 'unavailable' } } as WhoVotedRead);
  chooseTab('Rationales');
  expect(
    screen.getByText(
      'We could not load the rationales. The votes are not affected.',
    ),
  ).toBeInTheDocument();
});

test('a truncated rationales read marks the tab count as a lower bound', () => {
  const rows = [
    vote(drepId(1), {
      name: 'DRep 1',
      rationale: { url: 'https://example.com/1.json', hash: null },
    }),
  ];
  view({
    ...ok(dreps),
    rationales: { kind: 'ok', rows, truncated: true },
  } as WhoVotedRead);
  chooseTab('Rationales (1+)');
  expect(
    screen.getByText('Only the first 1,000 DRep votes are read.', {
      exact: false,
    }),
  ).toBeInTheDocument();
});

test('an unhashed rationale with no openable address says so instead of rendering nothing', () => {
  const rows = [
    vote(drepId(1), {
      name: 'DRep 1',
      rationale: { url: 'ftp://example.com/1.json', hash: null },
    }),
  ];
  view({
    ...ok(dreps),
    rationales: { kind: 'ok', rows, truncated: false },
  } as WhoVotedRead);
  chooseTab('Rationales (1)');
  expect(
    screen.getByText('The rationale file could not be loaded.'),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('link', { name: /Open the rationale file/ }),
  ).toBeNull();
});

const withRationales = (count: number) =>
  ({
    ...ok(dreps),
    rationales: {
      kind: 'ok',
      rows: Array.from({ length: count }, (_, i) =>
        vote(drepId(i + 1), {
          name: `DRep ${i + 1}`,
          rationale: {
            url: 'https://example.org/r.json',
            hash: 'ab'.repeat(32),
          },
        }),
      ),
      truncated: false,
    },
  }) as WhoVotedRead;

test('Expand all opens every rationale and Collapse all closes them', () => {
  view(withRationales(3));
  chooseTab('Rationales (3)');
  const open = () => screen.queryAllByRole('button', { name: 'Show less' });
  expect(open()).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
  expect(open()).toHaveLength(3);
  // One can still be closed on its own.
  fireEvent.click(open()[0]);
  expect(open()).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }));
  expect(open()).toHaveLength(0);
});

test('the card opens on the tab chosen last time, unless there are no rationales', async () => {
  const selected = () => screen.getAllByRole('tab', { selected: true })[0];
  const first = view(withRationales(2));
  chooseTab('Rationales (2)');
  first.unmount();
  const second = view(withRationales(1));
  await waitFor(() => expect(selected()).toHaveTextContent('Rationales (1)'));
  second.unmount();
  view(withRationales(0));
  await waitFor(() => expect(selected()).toHaveTextContent('Votes'));
});

test.each(['Expand all', 'Read full rationale'])(
  '"%s" opens the capped list, and changing page keeps it open',
  (name) => {
    stubContentHeight(5000);
    view(withRationales(30));
    chooseTab('Rationales (30)');
    const capped = () => document.querySelector('[data-capped]');
    const more = () =>
      screen.queryByRole('button', { name: 'Show more rationales' });
    expect(more()).toHaveAttribute('aria-expanded', 'false');
    expect(capped()).toContainElement(screen.getByText('#1'));
    for (const outside of [
      screen.getByText(/^30 DRep rationales/),
      screen.getByRole('button', { name: 'Expand all' }),
      screen.getByRole('navigation', { name: 'Rationale pages' }),
    ])
      expect(capped()).not.toContainElement(outside);

    fireEvent.click(screen.getAllByRole('button', { name })[0]);
    expect(capped()).toBeNull();
    expect(more()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(screen.getByText('#25')).toBeInTheDocument();
    expect(capped()).toBeNull();
  },
);

test('changing page while the list is capped leaves it capped', () => {
  stubContentHeight(5000);
  view(withRationales(30));
  chooseTab('Rationales (30)');
  fireEvent.click(screen.getByRole('button', { name: /Next/ }));
  expect(screen.getByText('#25')).toBeInTheDocument();
  expect(document.querySelector('[data-capped]')).not.toBeNull();
});
