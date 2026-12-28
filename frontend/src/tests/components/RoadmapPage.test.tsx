import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import { calendarFor } from '@/components/roadmap/projectActivity';
import { RoadmapPage } from '@/components/roadmap/RoadmapPage';
import { expectNoAxeViolations } from './ui/helpers';
import messages from '../../../messages/en.json';

vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => '/en/roadmap',
  useRouter: () => ({ prefetch: vi.fn() }),
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const at = (path: string) =>
  `https://gitlab.2lovelaces.io/voltaire/www.1694.io/-/${path}`;
// One item per period, each on the last day its period includes.
const days = [
  '2026-12-17',
  '2026-12-10',
  '2026-11-24',
  '2026-09-25',
  '2026-01-05',
];
const page = {
  changes: [
    ...days.map((on, index) => ({
      kind: 'new',
      title: `Feature ${index}`,
      url: at(`merge_requests/${index + 1}`),
      on,
    })),
    {
      kind: 'fixed',
      title: 'Show DRep pictures',
      url: at('merge_requests/9'),
      on: '2026-12-22',
    },
  ],
  work: [
    ...Array.from({ length: 11 }, (_, index) => ({
      title: `Planned task ${index}`,
      url: at(`work_items/${index + 1}`),
      status: 'planned',
    })),
    {
      title: 'Redraw the epoch chart',
      url: at('work_items/40'),
      status: 'review',
    },
    {
      title: 'Search old epochs',
      url: at('work_items/41'),
      status: 'progress',
    },
  ],
  issues: [
    { openedOn: '2026-12-20', closedOn: '2026-12-22' },
    { openedOn: '2026-12-01', closedOn: '2026-12-09' },
    { openedOn: '2026-01-01', closedOn: null },
  ],
  milestones: [{ title: 'v3', url: at('milestones/3'), open: 1, closed: 3 }],
  releases: [
    { name: 'v2.48.0', url: at('releases/v2.48.0'), on: '2026-12-23' },
  ],
  checks: [
    { passed: true, url: at('pipelines/2'), on: '2026-12-23' },
    { passed: false, url: at('pipelines/1'), on: '2026-12-01' },
  ],
  commitDays: [
    { on: '2025-11-30', count: 4 },
    { on: '2026-12-10', count: 19 },
    { on: '2026-12-15', count: 7 },
    { on: '2026-12-22', count: 164 },
  ],
  timeDays: [
    { on: '2026-01-05', seconds: 3_600_000 },
    { on: '2026-09-25', seconds: 7200 },
    { on: '2026-12-10', seconds: 5400 },
    { on: '2026-12-22', seconds: 9000 },
    { on: '2026-12-23', seconds: -1800 },
  ],
};
const empty = {
  changes: [],
  work: [],
  issues: [],
  milestones: [],
  releases: [],
  checks: [],
  commitDays: [],
  timeDays: [],
};

function view(answer: (address: string) => Response) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (address: string) => answer(address)),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider messages={messages} locale="en" timeZone="UTC">
        <main>
          <RoadmapPage />
        </main>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
const commitsOf = (on: string) =>
  Array.from({ length: 7 }, (_, index) => ({
    kind: index ? 'other' : 'new',
    title: `Work ${index} of ${on}`,
    hash: `abc${index}`,
    url: at(`commit/${on}-${index}`),
  }));
const loaded = (data: object) => (address: string) => {
  const day = /\/commits\/(.+)$/.exec(address)?.[1];
  return Response.json({
    refreshedAt: '2026-12-23T10:00:00.000Z',
    data: day ? commitsOf(day) : data,
  });
};
const figure = (name: string) =>
  screen.getAllByText(name).find((node) => node.tagName === 'DT')!
    .parentElement;
const region = (title: string) =>
  within(
    screen.getByRole('heading', { level: 2, name: title }).closest('section')!,
  );

test('opens on 90 days and recounts for every period', async () => {
  view(loaded(page));
  const chosen = await screen.findByRole('button', { name: '90 days' });
  expect(chosen).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText(/v2\.48\.0/, { selector: 'p a' })).toBeVisible();
  for (const [period, news, split, hours, closed] of [
    [
      '90 days',
      4,
      '54 new · 1 fixed',
      '6Last 90 days',
      '2Half were closed within 2 days',
    ],
    [
      '7 days',
      1,
      '21 new · 1 fixed',
      '2Last 7 days',
      '1Half were closed within 2 days',
    ],
    [
      '14 days',
      2,
      '32 new · 1 fixed',
      '4Last 14 days',
      '1Half were closed within 2 days',
    ],
    [
      '30 days',
      3,
      '43 new · 1 fixed',
      '4Last 30 days',
      '2Half were closed within 2 days',
    ],
    [
      'All time',
      5,
      '65 new · 1 fixed',
      '1,006All time',
      '2Half were closed within 2 days',
    ],
  ] as const) {
    fireEvent.click(screen.getByRole('button', { name: period }));
    expect(figure('New features and fixes')).toHaveTextContent(
      `New features and fixes${split}`,
    );
    expect(figure('Hours logged')).toHaveTextContent(`Hours logged${hours}`);
    expect(figure('Requests and tasks closed')).toHaveTextContent(closed);
    expect(
      region("What's new").getByRole('button', { name: `New ${news}` }),
    ).toBeVisible();
    const pace = region('Pace').getAllByRole('row').slice(1);
    const total = pace.reduce(
      (sum, row) =>
        sum + Number(within(row).getAllByRole('cell')[0].textContent),
      0,
    );
    expect(total).toBe(news);
  }
});

test('switches between new and fixed, marking titles as English', async () => {
  view(loaded(page));
  fireEvent.click(await screen.findByRole('button', { name: 'Fixed 1' }));
  const news = region("What's new");
  expect(news.getByText('Show DRep pictures')).toHaveAttribute('lang', 'en');
  expect(news.queryByText('Feature 0')).not.toBeInTheDocument();
  await expectNoAxeViolations(document.body);
});

test('searches and filters open work, and says when nothing matches', async () => {
  view(loaded(page));
  await screen.findByText(
    '13 open right now. Search to see if yours is already here.',
  );
  const work = region("What we're working on");
  expect(work.getAllByRole('link')).toHaveLength(10);
  fireEvent.click(work.getByRole('button', { name: 'Show more' }));
  expect(work.getAllByRole('link')).toHaveLength(13);
  expect(work.getAllByRole('link')[10]).toHaveFocus();
  const search = work.getByRole('searchbox', { name: 'Search open work' });
  fireEvent.change(search, { target: { value: 'EPOCH chart' } });
  expect(work.getByRole('status')).toHaveTextContent('1 result');
  expect(work.getByRole('link')).toHaveTextContent('Redraw the epoch chart');
  fireEvent.click(work.getByRole('button', { name: 'Planned' }));
  expect(
    work.getByText('No open work matches. You can report it to us.'),
  ).toBeVisible();
});

test('shows milestones and release checks for the period', async () => {
  view(loaded(page));
  expect(await screen.findByText('3 of 4 done')).toBeVisible();
  expect(
    screen.getByText('1 of 2 automated checks passed before release.'),
  ).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '7 days' }));
  expect(
    screen.getByText('1 of 1 automated checks passed before release.'),
  ).toBeVisible();
});

test('has empty states', async () => {
  view(loaded(empty));
  expect(
    await screen.findByText('Nothing finished in this period.'),
  ).toBeVisible();
  for (const text of [
    'No open milestones right now.',
    'No checks finished in this period.',
    'No commits in this period.',
  ])
    expect(screen.getByText(text)).toBeVisible();
});

test('keeps the report button when figures are unavailable, and can retry', async () => {
  let ready = false;
  view((address) =>
    ready ? loaded(page)(address) : new Response(null, { status: 503 }),
  );
  expect(
    await screen.findByText('Project figures are not available'),
  ).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Report a bug or request a feature' }),
  ).toBeEnabled();
  ready = true;
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('button', { name: '90 days' })).toBeVisible();
});

test('stacks the cards in two independent columns', async () => {
  view(loaded(page));
  await screen.findByRole('button', { name: '90 days' });
  const column = (title: string) =>
    screen.getByRole('heading', { level: 2, name: title }).closest('section')!
      .parentElement;
  const [left, right] = [
    column(messages.roadmapPage.pace),
    column(messages.roadmapPage.flow),
  ];
  expect(left).not.toBe(right);
  expect(column(messages.roadmapPage.whatsNew)).toBe(left);
  expect(column(messages.roadmapPage.milestones)).toBe(left);
  expect(column(messages.roadmapPage.checks)).toBe(right);
  expect(column(messages.roadmapPage.latestReleases)).toBe(right);
});

test('the git log follows the page period', async () => {
  view(loaded(page));
  await screen.findByRole('button', { name: '90 days' });
  for (const [period, days, lead] of [
    ['90 days', 90, '190 commits · Last 90 days'],
    ['7 days', 7, '164 commits · Last 7 days'],
    ['14 days', 14, '190 commits · Last 14 days'],
    ['30 days', 30, '190 commits · Last 30 days'],
    ['All time', 389, '194 commits · All time'],
  ] as const) {
    fireEvent.click(screen.getByRole('button', { name: period }));
    const log = region('Git log');
    expect(log.getAllByRole('radio')).toHaveLength(days);
    expect(
      log.getByText(`${lead} · Busiest day: Dec 22, 2026, with 164`),
    ).toBeVisible();
    expect(
      log.getByRole('radio', { name: 'Dec 22, 2026: 164 commits' }),
    ).toBeChecked();
  }
  expect(region('Git log').queryByRole('combobox')).not.toBeInTheDocument();
});

test('lists the commits of the day chosen by click, key or button', async () => {
  view(loaded(page));
  const link = await screen.findByRole('link', { name: /abc0/ });
  const log = region('Git log');
  expect(link).toHaveAttribute('href', at('commit/2026-12-22-0'));
  expect(log.getByText('Work 0 of 2026-12-22')).toHaveAttribute('lang', 'en');
  expect(log.getAllByRole('link')).toHaveLength(5);
  fireEvent.click(log.getByRole('button', { name: 'Show more' }));
  expect(log.getAllByRole('link')).toHaveLength(7);
  expect(log.getAllByRole('link')[5]).toHaveFocus();

  const latest = log.getByRole('radio', { name: 'Dec 22, 2026: 164 commits' });
  // With Alt it is the browser's own shortcut for going back.
  expect(fireEvent.keyDown(latest, { key: 'ArrowLeft', altKey: true })).toBe(
    true,
  );
  expect(latest).toBeChecked();
  fireEvent.keyDown(latest, { key: 'ArrowLeft' });
  const weekBefore = log.getByRole('radio', {
    name: 'Dec 15, 2026: 7 commits',
  });
  expect(weekBefore).toBeChecked();
  expect(weekBefore).toHaveFocus();
  expect(await log.findByText('Work 0 of 2026-12-15')).toBeVisible();

  const earlier = log.getByRole('button', { name: 'Earlier' });
  earlier.focus();
  fireEvent.click(earlier);
  expect(
    log.getByRole('radio', { name: 'Dec 10, 2026: 19 commits' }),
  ).toBeChecked();
  expect(earlier).toBeDisabled();
  expect(log.getByRole('button', { name: 'Later' })).toHaveFocus();

  fireEvent.click(log.getByRole('radio', { name: 'Dec 11, 2026: no commits' }));
  expect(log.getByText('No commits on this day.')).toBeVisible();
  expect(fetch).not.toHaveBeenCalledWith(
    expect.stringContaining('/commits/2026-12-11'),
    expect.anything(),
  );
  await expectNoAxeViolations(document.body);
});

test('a day that cannot be loaded can be retried', async () => {
  let ready = false;
  view((address) =>
    ready || !address.includes('/commits/')
      ? loaded(page)(address)
      : new Response(null, { status: 503 }),
  );
  expect(
    await screen.findByText('These commits could not be loaded.'),
  ).toBeVisible();
  ready = true;
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Work 0 of 2026-12-22')).toBeVisible();
});

test('leaves out what an older saved copy does not hold', async () => {
  view(loaded({ ...page, commitDays: undefined, timeDays: undefined }));
  await screen.findByRole('button', { name: '90 days' });
  expect(
    screen.queryByRole('heading', { name: 'Git log' }),
  ).not.toBeInTheDocument();
  expect(screen.queryByText('Hours logged')).not.toBeInTheDocument();
});

test('names a month only where there is room for it', () => {
  const months = (from: string, length: number) =>
    calendarFor(
      Array.from({ length }, (_, index) => ({
        on: new Date(Date.parse(from) + index * 86_400_000)
          .toISOString()
          .slice(0, 10),
        count: 0,
      })),
    ).months;
  // 24 November 2026 is a Tuesday, one column before 1 December.
  expect(months('2026-11-24', 30)).toEqual([{ from: '2026-12-01', week: 1 }]);
  expect(months('2026-12-17', 7)).toEqual([{ from: '2026-12-17', week: 0 }]);
});
