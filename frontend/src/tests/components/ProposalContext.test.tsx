import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { ProposalContext } from '@/components/votingCenter/ProposalContext';
import { getGovernanceActionDetail } from '@/services/requests/governanceActions';
import { governanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import fixture from '../../../cypress/fixtures/governance-action-route.json';
import type { WorkAward } from '@/lib/entityBodyOfWork';
import { governanceActionRef } from '@/lib/governanceActionId';
import { getEntityAwards } from '@/services/requests/getEntityAwards';
import { getEntityBodyOfWork } from '@/services/requests/getEntityBodyOfWork';
import { getEntityProfile } from '@/services/requests/getEntityProfile';
import { wholeText } from '@/tests/utils/wholeText';
import { expectNoAxeViolations, renderUi } from './ui/helpers';

vi.mock('@/services/requests/governanceActions', () => ({
  getGovernanceActionDetail: vi.fn(),
}));
vi.mock('@/services/requests/getEntityAwards', () => ({
  getEntityAwards: vi.fn(),
}));
vi.mock('@/services/requests/getEntityBodyOfWork', () => ({
  getEntityBodyOfWork: vi.fn(),
}));
vi.mock('@/services/requests/getEntityProfile', () => ({
  getEntityProfile: vi.fn(),
}));

function show(state: 'match' | 'mismatch') {
  const data = governanceActionDetailRecord.parse(fixture.record);
  data.identity.entity = null;
  data.treasury = null;
  Object.assign(data.anchor, {
    state,
    motivation: '### Alignment with Cardano Pillars',
    rationale:
      '### Milestones/Budget breakdown\n\n| Milestones | Duration | Cost |\n| --- | --- | --- |\n| **Total** | 12 weeks | ₳514,445 |',
  });
  vi.mocked(getGovernanceActionDetail).mockResolvedValue({ kind: 'ok', data });
  renderUi(
    <QueryClientProvider client={new QueryClient()}>
      <ProposalContext
        action={data.id}
        entries={[]}
        listed={[]}
        pinned={false}
        rows={{ asks: true }}
        onRow={vi.fn()}
      />
    </QueryClientProvider>,
  );
}

test('renders verified Cast Vote proposal headings and budget table as Markdown', async () => {
  show('match');
  expect(await screen.findByText(fixture.record.anchor.abstract)).toBeVisible();
  expect(
    screen.getByRole('heading', { name: 'Alignment with Cardano Pillars' }),
  ).toBeVisible();
  expect(
    screen.getByRole('heading', { name: 'Milestones/Budget breakdown' }),
  ).toBeVisible();
  const budget = within(screen.getByRole('table'));
  expect(budget.getByRole('columnheader', { name: 'Cost' })).toBeVisible();
  expect(
    budget.getByRole('cell', { name: 'Total' }).querySelector('strong'),
  ).toHaveTextContent('Total');
}, 15000);

test('does not render unverified Cast Vote proposal text', async () => {
  show('mismatch');
  await screen.findByText(/verified proposal text/i);
  expect(
    screen.queryByText(fixture.record.anchor.abstract),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
}, 15000);

describe('who is asking', () => {
  const action = fixture.record.id;
  const ref = (n: number) => `${String(n).padStart(64, '0')}#0`;
  const ada = (value: string) => ({ currency: 'ADA', value });
  const award = (n: number, more: object = {}) =>
    ({
      source: 'cardano-treasury',
      id: ref(n),
      round: { label: 'Cardano Budget 2026' },
      title: `Award ${n}`,
      record: { kind: 'governance-action', id: ref(n) },
      status: 'enacted',
      date: '2026-03-01',
      amount: {
        availability: 'published',
        meaning: 'withdrawn',
        ...ada('1000'),
      },
      shared: false,
      ...more,
    }) as WorkAward;
  const pallas2025 = award(2, {
    title: 'Pallas 2025',
    date: '2025-08-01',
    round: { label: '2025 Cardano Budget' },
    amount: { availability: 'published', meaning: 'withdrawn', ...ada('500') },
  });
  const awards = [
    award(1, { reached: [ada('240')] }),
    pallas2025,
    // The action itself, enacted since.
    award(3, { id: governanceActionRef(action)! }),
  ];
  const work = (repositories: object[] = []) =>
    ({
      groups: [],
      repositories,
      awardsWithoutWork: [],
      apps: [],
      commits: null,
      sources: { funding: [], github: null, leaderboard: null },
    }) as never;
  const pallas = (link: string) => ({
    name: 'txpipe/pallas',
    awards: [
      {
        link,
        organisation: null,
        source: 'cardano-treasury',
        award: pallas2025,
      },
    ],
    requests: [
      {
        link: 'confirmed',
        organisation: null,
        action: governanceActionRef(action),
      },
    ],
  });
  const profile = {
    status: 'found',
    value: {
      identity: {
        kind: { value: 'company' },
        description: { value: 'Builds open-source Cardano tools.' },
        links: [{ kind: 'website', value: 'https://txpipe.io/' }],
      },
    },
  } as never;
  const entity = {
    slug: 'txpipe',
    name: 'TxPipe',
    status: 'unclaimed',
    logo: null,
    tie: { basis: 'public_record', recordedOn: '2026-12-01' },
  };
  const record = (more: {
    id?: string;
    title?: string;
    entity?: object | null;
    returnsTo?: string;
    withdrawals?: object[];
  }) => {
    const data = structuredClone(fixture.record) as never as {
      id: string;
      title: string;
      treasury: object | null;
      identity: Record<string, unknown>;
    };
    data.id = more.id ?? action;
    data.title = more.title ?? 'This action';
    data.treasury = more.withdrawals
      ? {
          withdrawalsAvailability: 'measured',
          withdrawals: more.withdrawals,
        }
      : null;
    data.identity.entity = more.entity === undefined ? entity : more.entity;
    data.identity.depositReturnAddress = more.returnsTo ?? 'stake1uown';
    return { kind: 'ok', data } as never;
  };
  const readAwards = (list = awards, sources: object[] = []) =>
    vi
      .mocked(getEntityAwards)
      .mockResolvedValue({ kind: 'awards', awards: list, sources } as never);

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getGovernanceActionDetail).mockResolvedValue(record({}));
    readAwards();
    vi.mocked(getEntityBodyOfWork).mockResolvedValue(work());
    vi.mocked(getEntityProfile).mockResolvedValue(profile);
  });

  function Screen({
    pinned = true,
    listed = [],
  }: {
    pinned?: boolean;
    listed?: { action: string; title: string | null }[];
  }) {
    const [rows, setRows] = useState({});
    const [client] = useState(() => new QueryClient());
    return (
      <QueryClientProvider client={client}>
        <ProposalContext
          action={action}
          entries={[]}
          listed={listed}
          pinned={pinned}
          rows={rows}
          onRow={(row, open) => setRows((was) => ({ ...was, [row]: open }))}
        />
      </QueryClientProvider>
    );
  }
  const row = () => screen.getByRole('button', { name: /^Who is asking/ });
  const region = (name: string) => screen.findByRole('region', { name });

  test('starts open beside a pinned vote bar, with the entity and its treasury record', async () => {
    const { container } = renderUi(<Screen />);
    const side = within(await region('TxPipe'));
    expect(row()).toHaveAttribute('aria-expanded', 'true');
    expect(
      await side.findByText('Builds open-source Cardano tools.'),
    ).toBeVisible();
    expect(side.getByText('Company')).toBeVisible();
    expect(side.getByText('Not claimed')).toBeVisible();
    expect(side.getByText('Public record')).toBeVisible();
    expect(side.getByRole('link', { name: /txpipe\.io/ })).toHaveAttribute(
      'href',
      'https://txpipe.io/',
    );
    expect(
      side.getByRole('link', { name: /View full entity record/ }),
    ).toHaveAttribute('target', '_blank');

    const treasury = within(await region('Treasury record'));
    // Not ₳2,500: the action being voted on is not an earlier award.
    expect(await treasury.findByText(wholeText('₳ 1,500'))).toBeVisible();
    expect(treasury.getByText('2 other actions')).toBeVisible();
    expect(treasury.getByText(wholeText('₳ 240'))).toBeVisible();
    expect(treasury.getByText('24% of 2026 awards')).toBeVisible();
    expect(treasury.getByText('2025 not published')).toBeVisible();
    await expectNoAxeViolations(container);
  }, 15000);

  test('closed, it still gives the key fact, and reads only what that needs', async () => {
    renderUi(<Screen pinned={false} />);
    await waitFor(() =>
      expect(row()).toHaveAccessibleName(/TxPipe · ₳\s1,500 awarded before/),
    );
    expect(row()).toHaveAttribute('aria-expanded', 'false');
    expect(getEntityProfile).not.toHaveBeenCalled();
    expect(getEntityBodyOfWork).not.toHaveBeenCalled();
  });

  // A native button, so Enter and Space work. Cypress presses the real keys.
  test('opens and closes apart from "What it asks for"', async () => {
    renderUi(<Screen pinned={false} />);
    await screen.findByText(/awarded before/);
    expect(row().tagName).toBe('BUTTON');
    fireEvent.click(row());
    expect(row()).toHaveAttribute('aria-expanded', 'true');
    expect(await region('Treasury record')).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'What it asks for' }),
    ).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(row());
    expect(row()).toHaveAttribute('aria-expanded', 'false');
  });

  test('lists every earlier award by round, and names a shared one that is in no total', async () => {
    readAwards([...awards, award(4, { title: 'Joint work', shared: true })]);
    renderUi(<Screen />);
    const treasury = within(await region('Treasury record'));
    expect(await treasury.findByText(wholeText('₳ 1,500'))).toBeVisible();
    expect(
      treasury.getByText(
        '1 award shared with another entity is not in the total',
      ),
    ).toBeVisible();
    fireEvent.click(
      treasury.getByRole('button', { name: 'Show all 3 awards' }),
    );
    expect(
      treasury.getAllByRole('heading', { level: 4 }).map((h) => h.textContent),
    ).toEqual(['Cardano Budget 2026', '2025 Cardano Budget']);
    const item = (name: RegExp) =>
      within(treasury.getByRole('link', { name }).closest<HTMLElement>('li')!);
    expect(item(/Award 1/).getByText(wholeText('₳ 240 paid'))).toBeVisible();
    expect(
      item(/Pallas 2025/).getByText('Payments not published'),
    ).toBeVisible();
    expect(
      item(/Joint work/).getByText(/Shared with another entity/),
    ).toBeVisible();
    expect(
      treasury.getByRole('button', { name: 'Hide awards' }),
    ).toHaveAttribute('aria-expanded', 'true');
  });

  test('gives ada and another currency a line each', async () => {
    readAwards([
      award(1, { reached: [ada('240')] }),
      award(2, { reached: [{ currency: 'USDM', value: '70' }] }),
    ]);
    renderUi(<Screen />);
    const treasury = within(await region('Treasury record'));
    expect(await treasury.findByText(wholeText('₳ 240'))).toBeVisible();
    expect(treasury.getByText(wholeText('70 USDM'))).toBeVisible();
    expect(treasury.getByText('24% of 1 award')).toBeVisible();
    expect(treasury.getByText(/^1 award is in no percentage/)).toBeVisible();
  });

  test.each([
    ['suggested', 'Suggested match, not yet confirmed'],
    ['confirmed', 'Confirmed match'],
  ])('says that %s work was funded before', async (link, words) => {
    vi.mocked(getEntityBodyOfWork).mockResolvedValue(work([pallas(link)]));
    renderUi(<Screen />);
    const box = (
      await screen.findByText(wholeText('txpipe/pallas was funded before'))
    ).closest<HTMLElement>('[data-funded-before]')!;
    expect(box).toHaveTextContent('₳ 500 · 2025 Cardano Budget');
    expect(within(box).getByText(words)).toBeVisible();
    expect(
      within(await region('TxPipe')).getByText('1', { selector: 'dd' }),
    ).toBeVisible();
  });

  test('says so when the treasury could not be read for the body of work', async () => {
    const unread = { source: 'cardano-treasury', availability: 'unavailable' };
    vi.mocked(getEntityBodyOfWork).mockResolvedValue({
      ...(work() as object),
      sources: { funding: [unread], github: null, leaderboard: null },
    } as never);
    renderUi(<Screen />);
    const treasury = within(await region('Treasury record'));
    expect(
      await treasury.findByText(/could not check whether work/),
    ).toBeVisible();
    vi.mocked(getEntityBodyOfWork).mockResolvedValue(
      work([pallas('confirmed')]),
    );
    fireEvent.click(treasury.getByRole('button', { name: 'Try again' }));
    expect(
      await treasury.findByText(wholeText('txpipe/pallas was funded before')),
    ).toBeVisible();
  });

  test('shows that the check for earlier funding is still running', async () => {
    vi.mocked(getEntityBodyOfWork).mockReturnValue(new Promise(() => {}));
    renderUi(<Screen />);
    const treasury = within(await region('Treasury record'));
    expect(await treasury.findByText(wholeText('₳ 1,500'))).toBeVisible();
    expect(treasury.getByRole('status')).toHaveTextContent(/Reading/);
  });

  test('an award that paid nothing so far says so in the list', async () => {
    readAwards([award(1, { reached: [] })]);
    renderUi(<Screen />);
    const treasury = within(await region('Treasury record'));
    fireEvent.click(
      await treasury.findByRole('button', { name: 'Show the award' }),
    );
    expect(
      within(treasury.getByRole('listitem')).getByText(wholeText('₳ 0 paid')),
    ).toBeVisible();
  });

  test('says nothing about work that is linked to one award only', async () => {
    vi.mocked(getEntityBodyOfWork).mockResolvedValue(
      work([{ ...pallas('confirmed'), requests: [] }]),
    );
    renderUi(<Screen />);
    await within(await region('TxPipe')).findByText('1', { selector: 'dd' });
    expect(screen.queryByText(/funded before/)).not.toBeInTheDocument();
  });

  test('names a source it could not read', async () => {
    readAwards(awards, [
      { source: 'cardano-treasury', availability: 'read' },
      { source: 'project-catalyst', availability: 'unavailable' },
    ]);
    renderUi(<Screen />);
    expect(
      await screen.findByText(
        /could not read the awards from Project Catalyst/,
      ),
    ).toBeVisible();
  });

  test('an entity without earlier awards is not shown as zero', async () => {
    readAwards([]);
    renderUi(<Screen />);
    const treasury = within(await region('Treasury record'));
    expect(
      await treasury.findByText(/no earlier treasury award/),
    ).toBeVisible();
    expect(treasury.queryByText(/₳/)).not.toBeInTheDocument();
  });

  test.each([
    ['the request fails', () => Promise.reject(new Error('down'))],
    [
      'the treasury is unavailable',
      () =>
        Promise.resolve({
          kind: 'awards',
          awards: [],
          sources: [
            { source: 'cardano-treasury', availability: 'unavailable' },
          ],
        }),
    ],
  ])('says so and retries when %s', async (_, answer) => {
    vi.mocked(getEntityAwards).mockImplementation(answer as never);
    renderUi(<Screen />);
    const treasury = within(await region('Treasury record'));
    expect(
      await treasury.findByText(/could not read the treasury record/),
    ).toBeVisible();
    expect(treasury.queryByText(/₳|no earlier/)).not.toBeInTheDocument();
    readAwards();
    fireEvent.click(treasury.getByRole('button', { name: 'Try again' }));
    expect(await treasury.findByText(wholeText('₳ 1,500'))).toBeVisible();
  });

  test('a profile or body of work that fails leaves the record readable, and can be read again', async () => {
    vi.mocked(getEntityProfile).mockResolvedValue({ status: 'failed' });
    vi.mocked(getEntityBodyOfWork).mockRejectedValue(new Error('down'));
    renderUi(<Screen />);
    const treasury = within(await region('Treasury record'));
    expect(
      await treasury.findByText(/could not check whether work/),
    ).toBeVisible();
    expect(await treasury.findByText(wholeText('₳ 1,500'))).toBeVisible();
    const side = within(await region('TxPipe'));
    expect(await side.findByText(/could not read the details/)).toBeVisible();
    expect(
      side.getByText('Could not be read', { selector: 'dd' }),
    ).toBeVisible();
    vi.mocked(getEntityProfile).mockResolvedValue(profile);
    fireEvent.click(side.getByRole('button', { name: 'Try again' }));
    expect(
      await side.findByText('Builds open-source Cardano tools.'),
    ).toBeVisible();
  });

  test('a website that is no valid address does not break the card', async () => {
    const broken = structuredClone(profile) as never as {
      value: { identity: { links: { value: string }[] } };
    };
    broken.value.identity.links[0].value = 'https://[txpipe';
    vi.mocked(getEntityProfile).mockResolvedValue(broken as never);
    renderUi(<Screen />);
    expect(await screen.findByRole('link', { name: /\[txpipe/ })).toBeVisible();
  });

  test('a funding group links to its page in place of totals', async () => {
    vi.mocked(getEntityAwards).mockResolvedValue({
      kind: 'on group page',
      groups: ['intersect'],
    });
    renderUi(<Screen />);
    expect(
      await screen.findByRole('link', { name: /Go to the group page/ }),
    ).toHaveAttribute('href', expect.stringMatching(/\/intersect$/));
    expect(screen.queryByText('Awarded before')).not.toBeInTheDocument();
  });

  test('without a linked entity it starts closed and shows what the chain gives', async () => {
    const other = ref(7);
    vi.mocked(getGovernanceActionDetail).mockImplementation((id) =>
      Promise.resolve(
        id === other
          ? record({ id: other, entity: null })
          : record({
              entity: null,
              withdrawals: [
                {
                  address: 'stake17script',
                  amountLovelace: '5',
                  isScript: true,
                },
              ],
            }),
      ),
    );
    const { container } = renderUi(
      <Screen
        listed={[
          { action, title: 'This action' },
          { action: other, title: 'The other action' },
        ]}
      />,
    );
    await waitFor(() => expect(row()).toHaveAccessibleName(/No linked entity/));
    expect(row()).toHaveAttribute('aria-expanded', 'false');
    expect(getGovernanceActionDetail).toHaveBeenCalledTimes(1);
    fireEvent.click(row());
    expect(screen.getByText(/have not linked this action/)).toBeVisible();
    expect(screen.getByText('stake1uown')).toBeVisible();
    expect(screen.getByText(wholeText('stake17script (script)'))).toBeVisible();
    expect(screen.getByText(wholeText('₳ 100,000'))).toBeVisible();
    expect(
      await screen.findByText(
        wholeText(
          'The other action on your list returns its deposit to the same address.',
        ),
      ),
    ).toBeVisible();
    expect(getEntityAwards).not.toHaveBeenCalled();
    await expectNoAxeViolations(container);
  }, 15000);

  test('says when another action could not be checked for the same address', async () => {
    const other = ref(7);
    vi.mocked(getGovernanceActionDetail).mockImplementation((id) =>
      Promise.resolve(
        id === other ? { kind: 'unavailable' } : record({ entity: null }),
      ),
    );
    renderUi(
      <Screen listed={[{ action: other, title: 'The other action' }]} />,
    );
    await screen.findByText(/No linked entity/);
    fireEvent.click(row());
    expect(screen.getByText('Nothing withdrawn')).toBeVisible();
    expect(await screen.findByText(/could not be checked/)).toBeVisible();
    vi.mocked(getGovernanceActionDetail).mockResolvedValue(
      record({ id: other, entity: null }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByText(wholeText(/^The other action on your list/)),
    ).toBeVisible();
  });

  test('shows that other actions are still being checked for the same address', async () => {
    const other = ref(7);
    vi.mocked(getGovernanceActionDetail).mockImplementation((id) =>
      id === other
        ? new Promise(() => {})
        : Promise.resolve(record({ entity: null })),
    );
    renderUi(
      <Screen listed={[{ action: other, title: 'The other action' }]} />,
    );
    await screen.findByText(/No linked entity/);
    fireEvent.click(row());
    expect(screen.getByRole('status')).toHaveTextContent(/Reading/);
  });

  test('an action that cannot be read is not called unlinked', async () => {
    vi.mocked(getGovernanceActionDetail).mockResolvedValue({
      kind: 'unavailable',
    });
    renderUi(<Screen />);
    await waitFor(() =>
      expect(row()).toHaveAccessibleName(/Could not be read/),
    );
    fireEvent.click(row());
    expect(screen.queryByText(/not linked/)).not.toBeInTheDocument();
    vi.mocked(getGovernanceActionDetail).mockResolvedValue(record({}));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await region('Treasury record')).toBeVisible();
  });
});
