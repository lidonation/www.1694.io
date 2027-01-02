import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { WorkDone } from '@/components/actionWork/WorkDone';
import { locales } from '@/constants/locales';
import { actionWorkFixture } from '@/dev/fixtures/actionWork';
import {
  evidence,
  trackedTreasury,
  type TrackedState,
} from '@/dev/fixtures/treasuryTracking';
import { actionCards } from '@/services/requests/governanceActionCards.contract';
import type { ActionWork } from '@/services/requests/governanceActionWork.contract';
import { getGovernanceActionWork } from '@/services/requests/governanceActions';
import { expectNoAxeViolations, renderUi } from './ui/helpers';

vi.mock('@/services/requests/governanceActions', () => ({
  getGovernanceActionWork: vi.fn(),
}));
const read = vi.mocked(getGovernanceActionWork);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime('2026-12-28T12:00:00Z');
});
afterEach(() => {
  vi.useRealTimers();
  read.mockReset();
});

const noCode = (): ActionWork => ({
  ...actionWorkFixture(),
  repositories: [],
  progressPages: [],
  work: null,
});
function show(
  state: TrackedState | null,
  work: ActionWork | null = actionWorkFixture(),
  {
    edit = (treasury: ReturnType<typeof trackedTreasury>): unknown => treasury,
    locale = 'en',
    catalog = undefined as object | undefined,
  } = {},
) {
  read.mockResolvedValue(
    work ? { kind: 'ok', data: work } : { kind: 'unavailable' },
  );
  const treasury =
    state && actionCards.shape.treasury.parse(edit(trackedTreasury(state)));
  return renderUi(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <WorkDone id={actionWorkFixture().id} treasury={treasury} />
    </QueryClientProvider>,
    locale,
    catalog,
  );
}
const text = (node: Element) => node.textContent!.replace(/\s+/g, ' ');
const region = (name: string) => screen.findByRole('region', { name });
const milestone = (name: RegExp) => screen.getByRole('button', { name });

test('the bar gives what is paid, paused and not yet paid, in both currencies', async () => {
  const { container } = show('stablecoin');
  const card = await region('Milestones');
  expect(text(card)).toContain(
    '4 milestones were agreed. 1 is paid. 1 is paused.',
  );
  const legend = within(card).getAllByRole('listitem').slice(0, 3).map(text);
  expect(legend).toEqual([
    'Paid: 1 milestone18,474.4974 USDM₳ 1.18956',
    'Paused: 1 milestone18,474.4974 USDM₳ 1.18956',
    'Not yet paid: 2 milestones36,948.9948 USDM₳ 2.37912',
  ]);
  const bar = [...card.querySelectorAll<HTMLElement>('[data-bar-part]')];
  expect(bar.map((part) => [part.dataset.barPart, part.style.width])).toEqual([
    ['paid', '25%'],
    ['paused', '25%'],
    ['unpaid', '50%'],
  ]);
  await region('Work in the code');
  await expectNoAxeViolations(container);
});

test('one milestone is open at a time, and the one that changed last opens first', async () => {
  show('ada');
  const latest = milestone(/^Milestone 16\b/);
  expect(latest).toHaveAttribute('aria-expanded', 'true');
  const first = milestone(/^Milestone 1\b/);
  expect(first).toHaveAccessibleName(
    /Milestone 1 Release in the open source repository\. Paid/,
  );
  fireEvent.click(first);
  expect(first).toHaveAttribute('aria-expanded', 'true');
  expect(latest).toHaveAttribute('aria-expanded', 'false');
  const detail = first.closest('h3')!.parentElement!;
  expect(within(detail).getByText('Acceptance criteria')).toBeVisible();
  expect(detail).toHaveTextContent(/Live version on a testnet/);
  expect(detail).toHaveTextContent(/Submitted on September 2, 2026/);
  expect(detail).toHaveTextContent(/Approved on September 2, 2026/);
  expect(
    within(detail).getByRole('link', {
      name: /^View transaction: Milestone 1/,
    }),
  ).toHaveAttribute(
    'href',
    expect.stringMatching(/^https:\/\/cardanoscan\.io\/transaction\/a58458/),
  );
  expect(screen.getAllByRole('button', { name: /^Milestone / })).toHaveLength(
    18,
  );
  await region('Work in the code');
});

test('a milestone without criteria says so, and its date is never a due date', async () => {
  show('stablecoin');
  expect(milestone(/^Milestone 2\b/)).toHaveAccessibleName(
    /No criteria are published.*Can be paid since August 2, 2026/,
  );
  expect(milestone(/^Milestone 3\b/)).toHaveAccessibleName(
    /Can be paid from August 3, 2029/,
  );
  expect(document.body).not.toHaveTextContent(/due/i);
  await region('Work in the code');
});

test('evidence that could not be read is not reported as missing criteria', async () => {
  show('ada', actionWorkFixture(), {
    edit: (treasury) => ({
      ...treasury,
      distribution: {
        ...treasury.distribution,
        contracts: treasury.distribution.contracts.map((contract) => ({
          ...contract,
          evidence: null,
        })),
      },
    }),
  });
  expect(screen.queryByText('No criteria are published')).toBeNull();
  expect(
    screen.getByText(/The evidence could not be read from Sundae/),
  ).toBeVisible();
  await region('Work in the code');
});

test('the chart marks the weeks of the open milestone, and has its figures as text', async () => {
  const { container } = show('ada');
  const card = await region('Work in the code');
  const marks = () =>
    [...container.querySelectorAll<HTMLElement>('[data-marked]')].map(
      ({ dataset }) => dataset.marked,
    );
  // Milestone 16 was paid on Friday 14 August.
  expect(marks()).toEqual(['2026-08-10']);
  fireEvent.click(milestone(/^Milestone 1\b/));
  // Paid before enactment; handed in and approved on Wednesday 2 September.
  expect(marks()).toEqual(['2026-08-31']);
  const table = within(card).getByRole('table', { hidden: true });
  const row = within(table)
    .getAllByRole('row', { hidden: true })
    .find((each) => each.textContent?.startsWith('Aug 31'))!;
  expect(text(row)).toBe('Aug 3142Milestone 1');
  expect(text(card)).toContain(
    'The code does not say which milestone a commit belongs to, so none is counted under one.',
  );
  expect(
    [...card.querySelectorAll('dl > div')].map((each) => text(each)),
  ).toEqual([
    'Commits966',
    'Pull requests merged2',
    'Issues closed12',
    'Issues still open63',
    'Releases1',
  ]);
});

test('finished work is searched and filtered, and open work is the latest six', async () => {
  show('ada');
  const finished = await region('Finished');
  expect(within(finished).getAllByRole('link')).toHaveLength(10);
  fireEvent.click(within(finished).getByRole('button', { name: 'Show more' }));
  expect(within(finished).getAllByRole('link')).toHaveLength(12);
  fireEvent.change(within(finished).getByRole('searchbox'), {
    target: { value: 'leios HARD' },
  });
  expect(within(finished).getByRole('status')).toHaveTextContent('1 result');
  expect(within(finished).getByRole('link')).toHaveTextContent(
    'Hard-fork upgrade testing into Leios',
  );
  fireEvent.change(within(finished).getByRole('searchbox'), {
    target: { value: '#1192' },
  });
  expect(finished).toHaveTextContent('No finished work matches.');
  fireEvent.click(
    within(finished).getByRole('button', { name: 'Pull requests' }),
  );
  expect(within(finished).getByRole('link')).toHaveTextContent(
    'A provable security analysis',
  );
  const open = await region('Still open');
  expect(open).toHaveTextContent('63 open issues, latest change first.');
  expect(within(open).getAllByRole('link')).toHaveLength(7);
  expect(
    within(open).getByRole('link', { name: /^All open issues in/ }),
  ).toHaveAttribute(
    'href',
    'https://github.com/input-output-hk/ouroboros-leios/issues',
  );
});

test('a suggested, shared or old reading says so, and a team’s own page is only linked', async () => {
  const work = actionWorkFixture();
  const [repository] = work.repositories;
  work.shortened = true;
  work.repositories = [
    { ...repository, shared: true },
    {
      ...repository,
      name: 'input-output-hk/other',
      url: 'https://github.com/input-output-hk/other',
      link: 'confirmed',
      missingSince: '2026-12-01T00:00:00.000Z',
      read: { at: '2026-11-30T03:00:00.000Z', outOfDate: true },
    },
    {
      ...repository,
      name: 'input-output-hk/new',
      url: 'https://github.com/input-output-hk/new',
      link: 'confirmed',
      read: null,
    },
  ];
  show('ada', work);
  const sources = await region('Where the code comes from');
  const [first, second, third] = within(sources).getAllByRole('listitem');
  expect(first).toHaveTextContent(/Nobody has checked it yet/);
  expect(first).toHaveTextContent(/this work is not all theirs/);
  expect(first).toHaveTextContent(/Read from GitHub on Dec 27, 2026/);
  expect(second).toHaveTextContent(/Out of date/);
  expect(second).toHaveTextContent(/GitHub has not shown it since Dec 1, 2026/);
  expect(second).not.toHaveTextContent(/Nobody has checked/);
  expect(third).toHaveTextContent(/Not read from GitHub yet/);
  expect(
    within(sources).getByRole('link', { name: /Leios development tracker/ }),
  ).toHaveAttribute('href', 'https://engineering.iog.io/leios');
  expect(await region('Work in the code')).toHaveTextContent(
    'Only the last two years are counted. The action was enacted on May 29, 2026.',
  );
});

test('a repository that GitHub no longer shows has no link to its issues', async () => {
  const work = actionWorkFixture();
  work.repositories.push({
    ...work.repositories[0],
    name: 'input-output-hk/gone',
    url: 'https://github.com/input-output-hk/gone',
    missingSince: '2026-12-01T00:00:00.000Z',
  });
  show('ada', work);
  const open = await region('Still open');
  expect(
    within(open)
      .getAllByRole('link', { name: /^All open issues in/ })
      .map((link) => link.getAttribute('href')),
  ).toEqual(['https://github.com/input-output-hk/ouroboros-leios/issues']);
});

test('without linked code the milestones stay', async () => {
  show('ada', noCode());
  expect(
    await screen.findByText('No code is linked to this action yet.'),
  ).toBeVisible();
  expect(milestone(/^Milestone 16\b/)).toBeVisible();
  expect(screen.queryByRole('region', { name: 'Finished' })).toBeNull();
});

test.each([
  ['wallet', 'Paid to an ordinary wallet. No milestones are published.'],
  ['unmatched', 'This action has not been matched to a project.'],
  ['not-read', 'These figures have not been read from the chain yet.'],
] as const)(
  'without tracked milestones (%s) the code stays and the reason is given',
  async (state, reason) => {
    show(state);
    expect(await region('Work in the code')).toBeVisible();
    expect(screen.getByText(reason)).toBeVisible();
  },
);

test('with neither, one sentence is all there is', async () => {
  const { container } = show('wallet', noCode());
  await waitFor(() =>
    expect(text(container)).toBe(
      'No milestones are published and no code is linked, so there is no work to show yet.',
    ),
  );
});

test.each([
  ['not-read', 'These figures have not been read from the chain yet.'],
  ['unbalanced', /does not balance, so its figures are not shown/],
  ['off', 'Treasury tracking is not running on this site.'],
  ['unmatched', 'This action has not been matched to a project.'],
] as const)(
  'milestones that are not known (%s) are never called unpublished, also without code',
  async (state, reason) => {
    show(state, noCode());
    expect(
      await screen.findByText('No code is linked to this action yet.'),
    ).toBeVisible();
    expect(screen.getByText(reason)).toBeVisible();
    expect(document.body).not.toHaveTextContent(/No milestones are published/);
  },
);

test.each([
  [
    'a list that cannot be read',
    'Not available',
    (treasury: ReturnType<typeof trackedTreasury>) => ({
      ...treasury,
      distribution: {
        ...treasury.distribution,
        contracts: treasury.distribution.contracts.map((contract) => ({
          ...contract,
          milestones: [{ ...contract.milestones[0], txHash: 'x' }],
        })),
      },
    }),
  ],
  [
    'a network without treasury tracking',
    'Treasury tracking is not running on this site.',
    (treasury: ReturnType<typeof trackedTreasury>) => ({
      ...treasury,
      distribution: null,
      tracking: null,
    }),
  ],
])('%s is not reported as no milestones', async (_name, reason, edit) => {
  show('ada', noCode(), { edit });
  expect(
    await screen.findByText('No code is linked to this action yet.'),
  ).toBeVisible();
  expect(screen.getByText(reason)).toBeVisible();
  expect(document.body).not.toHaveTextContent(/No milestones are published/);
});

test('code that was not read yet shows no zero', async () => {
  const work = actionWorkFixture();
  work.work = null;
  work.repositories[0].read = null;
  const { container } = show('wallet', work);
  expect(
    await screen.findByText(
      'The linked code has not been read from GitHub yet.',
    ),
  ).toBeVisible();
  expect(container.querySelector('dl, table')).toBeNull();
});

test('a failed request can be tried again and never reads as no code', async () => {
  show('ada', null);
  const retry = await screen.findByRole('button', { name: 'Try again' });
  expect(
    screen.queryByText('No code is linked to this action yet.'),
  ).toBeNull();
  read.mockResolvedValue({ kind: 'ok', data: actionWorkFixture() });
  fireEvent.click(retry);
  expect(await region('Finished')).toBeVisible();
});

test('a project that pays for other actions too says so', async () => {
  show('shared');
  expect(screen.getByText(/also pays for another action/)).toBeVisible();
  await region('Work in the code');
});

test('two projects keep their own lists, and one milestone is open in all', async () => {
  show('ada', actionWorkFixture(), {
    edit: (treasury) => {
      const [contract] = treasury.distribution.contracts;
      const copies = ['A-1', 'A-2'].map((id) => ({
        ...contract,
        id,
        evidence,
      }));
      return {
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
      };
    },
  });
  expect(screen.getByText('A-1')).toBeVisible();
  expect(screen.getByText('A-2')).toBeVisible();
  const open = () =>
    screen
      .getAllByRole('button', { name: /^Milestone / })
      .filter((each) => each.getAttribute('aria-expanded') === 'true');
  expect(open()).toHaveLength(1);
  fireEvent.click(screen.getAllByRole('button', { name: /^Milestone 2\b/ })[1]);
  expect(open()).toHaveLength(1);
  await region('Work in the code');
});

test.each(locales.variants)('%s has every text', async (locale) => {
  const { default: catalog } = await import(`../../../messages/${locale}.json`);
  const work = actionWorkFixture();
  work.repositories[0].shared = true;
  for (const [state, answer] of [
    ['stablecoin', work],
    ['wallet', noCode()],
    ['wallet', null],
  ] as const) {
    const { container, unmount } = show(state, answer, { locale, catalog });
    await waitFor(() =>
      expect(container.querySelector('[data-work-loading]')).toBeNull(),
    );
    expect(container.textContent).not.toMatch(
      /governanceActionWork\.|\{\w+\}|<\/?(?:date|link)>/,
    );
    unmount();
  }
});
