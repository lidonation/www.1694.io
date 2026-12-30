import {
  render,
  screen,
  within,
  cleanup,
  fireEvent,
  waitFor,
} from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import type { FooterContributions } from '@/components/layout/footerContributions';
import Footer from '@/components/atoms/Footer';
import {
  ReportButton,
  ReportProvider,
} from '@/components/reports/ReportProvider';
import * as config from '@/components/layout/footer';
import { DOCUMENT_PUBLIC_ENV_GLOBAL } from '@/lib/publicEnv';
import { expectNoAxeViolations } from './ui/helpers';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import ja from '../../../messages/ja.json';
import sw from '../../../messages/sw.json';
import viMessages from '../../../messages/vi.json';
import zh from '../../../messages/zh.json';

const flags = vi.hoisted(() => ({ notes: false }));
vi.mock('@/components/layout/footer', async (original) => ({
  ...(await original<object>()),
  get NOTES_FOOTER_ENABLED() {
    return flags.notes;
  },
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => '/en',
  useRouter: () => ({ prefetch: vi.fn() }),
}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete window[DOCUMENT_PUBLIC_ENV_GLOBAL];
  flags.notes = false;
});
const translations = { en, de, ja, sw, vi: viMessages, zh };
function view(
  locale: keyof typeof translations = 'en',
  contributions?: FooterContributions,
) {
  vi.stubGlobal('fetch', async () => new Response(null, { status: 503 }));
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider
        locale={locale}
        messages={translations[locale]}
        timeZone="UTC"
      >
        <ReportProvider>
          <Footer contributions={contributions} />
        </ReportProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const contributionCards = {
  translations: {
    headline: { label: 'Supported languages', state: 'available', value: '6' },
    groups: [
      {
        label: 'Approved reviewers',
        metrics: [
          { label: 'German', state: 'unavailable' },
          { label: 'Japanese', state: 'available', value: '0' },
        ],
      },
    ],
    dialog: <p>Signup fixture</p>,
  },
  sponsorship: {
    headline: {
      label: 'Current balance · Preview',
      state: 'available',
      value: '12.345678 ADA',
    },
    dialog: <p>Donation fixture</p>,
  },
  feedback: <ReportButton />,
} satisfies FooterContributions;

const actions = [
  'Sign up to verify AI translations',
  'Donate to 1694.io',
  'Report a bug or request a feature',
];

test('adds no contribution UI until an action is wired, then adds only that card', () => {
  const { unmount } = view();
  expect(
    screen.queryByRole('heading', { name: 'Get involved' }),
  ).not.toBeInTheDocument();
  unmount();
  view('en', { feedback: contributionCards.feedback });
  const row = within(screen.getByRole('region', { name: 'Get involved' }));
  expect(row.getAllByRole('button')).toEqual([
    row.getByRole('button', { name: actions[2] }),
  ]);
});

test.each(['translations', 'sponsorship'] as const)(
  'keeps remaining metrics and all actions available when %s fails',
  (failed) => {
    const headline = contributionCards[failed].headline;
    view('en', {
      ...contributionCards,
      [failed]: {
        ...contributionCards[failed],
        headline: { label: headline.label, state: 'unavailable' },
      },
    });
    const row = within(screen.getByRole('region', { name: 'Get involved' }));
    expect(
      row.getAllByRole('button').map((button) => button.textContent),
    ).toEqual(actions);
    expect(row.queryByText(headline.value)).not.toBeInTheDocument();
    expect(row.getAllByText('Unavailable')).toHaveLength(2);
    expect(row.getByText('0')).toBeVisible();
    const other = failed === 'translations' ? 'sponsorship' : 'translations';
    expect(
      row.getByText(contributionCards[other].headline.value),
    ).toBeVisible();
  },
);

test('offers retry for an undated stale metric without hiding confirmed zero', () => {
  view('en', {
    sponsorship: {
      ...contributionCards.sponsorship,
      groups: [
        {
          label: 'Status',
          metrics: [
            {
              label: 'Open',
              state: 'stale',
              observedAt: 'invalid',
              value: '19',
            },
            { label: 'Closed', state: 'available', value: '0' },
          ],
        },
      ],
      onRefresh: vi.fn(),
    },
  });
  expect(screen.queryByText('19')).not.toBeInTheDocument();
  expect(screen.getByText('Unavailable')).toBeVisible();
  expect(screen.getByText('0')).toBeVisible();
  expect(
    screen.getByRole('button', { name: 'Retry: Sponsorship wallet' }),
  ).toBeEnabled();
});

test.each(['2026-12-16T15:19:00.000Z', '2026-12-16T15:21:00.000Z'])(
  'shares the sponsorship totals timestamp but keeps the balance check at %s separate',
  (balanceTime) => {
    const totalsTime = '2026-12-16T15:21:00.000Z';
    view('en', {
      sponsorship: {
        ...contributionCards.sponsorship,
        headline: {
          ...contributionCards.sponsorship.headline,
          observedAt: balanceTime,
        },
        groups: [
          {
            label: 'All time',
            metrics: [
              {
                label: 'Free transactions sponsored',
                state: 'available',
                value: '0',
                observedAt: totalsTime,
              },
              {
                label: 'Fees covered',
                state: 'available',
                value: '0 ADA',
                observedAt: totalsTime,
              },
            ],
          },
        ],
      },
    });
    const times = screen.getAllByText(/Last checked/);
    expect(times).toHaveLength(2);
    expect(times[0].closest('dd')).not.toBeNull();
    expect(times[1].closest('dd')).toBeNull();
    expect(times.map((time) => time.getAttribute('datetime'))).toEqual([
      balanceTime,
      totalsTime,
    ]);
  },
);

test('keeps individual check times when the breakdown has mixed freshness', () => {
  const observedAt = '2026-12-16T15:21:00.000Z';
  view('en', {
    sponsorship: {
      ...contributionCards.sponsorship,
      groups: [
        {
          label: 'All time',
          metrics: [
            {
              label: 'Free transactions sponsored',
              state: 'available',
              value: '0',
              observedAt,
            },
            {
              label: 'Fees covered',
              state: 'stale',
              value: '0 ADA',
              observedAt,
            },
          ],
        },
      ],
    },
  });
  expect(screen.getByText('0').querySelector('time')).toHaveTextContent(
    /^Last checked/,
  );
  expect(screen.getByText('0 ADA').querySelector('time')).toHaveTextContent(
    /^Out of date/,
  );
});

test('contains refresh failures and permits a second attempt without disabling the action', async () => {
  const refresh = vi
    .fn()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(undefined);
  view('en', {
    sponsorship: { ...contributionCards.sponsorship, onRefresh: refresh },
  });
  const button = screen.getByRole('button', {
    name: 'Refresh: Sponsorship wallet',
  });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(refresh).toHaveBeenCalledOnce();
  expect(
    await screen.findByText('Refresh failed. Please try again.'),
  ).toBeVisible();
  expect(screen.getByRole('button', { name: actions[1] })).toBeEnabled();
  fireEvent.click(
    screen.getByRole('button', { name: 'Retry: Sponsorship wallet' }),
  );
  await waitFor(() =>
    expect(button).toHaveTextContent('Refresh: Sponsorship wallet'),
  );
  expect(refresh).toHaveBeenCalledTimes(2);
});

test('shows a stale balance with its check time and retries only the affected source', () => {
  const refreshWallet = vi.fn();
  const refreshTranslations = vi.fn();
  view('en', {
    sponsorship: {
      ...contributionCards.sponsorship,
      headline: {
        label: 'Current balance · Preview',
        state: 'stale',
        value: '12.345678 ADA',
        observedAt: '2026-12-15T09:00:00Z',
      },
      groups: [
        {
          label: 'All time',
          metrics: [{ label: 'Fees covered', state: 'unavailable' }],
        },
      ],
      onRefresh: refreshWallet,
    },
    translations: {
      ...contributionCards.translations,
      onRefresh: refreshTranslations,
    },
  });
  expect(screen.getByText('12.345678 ADA')).toBeVisible();
  expect(
    screen.getByText(/Out of date · Last checked Dec 15, 2026/),
  ).toBeVisible();
  fireEvent.click(
    screen.getByRole('button', { name: 'Retry: Sponsorship wallet' }),
  );
  expect(refreshWallet).toHaveBeenCalledOnce();
  expect(refreshTranslations).not.toHaveBeenCalled();
  expect(
    screen.getByRole('button', { name: 'Donate to 1694.io' }),
  ).toBeEnabled();
});

test('opens and dismisses all three actions in reading order with focus returned', async () => {
  view('en', contributionCards);
  expect(screen.getAllByRole('contentinfo')).toHaveLength(1);
  const footer = screen.getByRole('contentinfo');
  const row = within(footer).getByRole('region', { name: 'Get involved' });
  const triggers = within(row).getAllByRole('button');
  expect(triggers.map((trigger) => trigger.textContent)).toEqual(actions);
  for (const [index, trigger] of triggers.entries()) {
    trigger.focus();
    fireEvent.click(trigger);
    expect(
      await screen.findByRole('dialog', { name: actions[index] }),
    ).toBeVisible();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(trigger).toHaveFocus());
  }
  expect(row.nextElementSibling).toHaveTextContent(
    'An independent public record. Not affiliated with GovTool.',
  );
  await expectNoAxeViolations(footer);
});

test('uses the stacked white logo, site line and exact independent-record wording', () => {
  view();
  expect(screen.getByRole('contentinfo')).toHaveAttribute('data-theme', 'dark');
  const logo = screen.getByRole('img', { name: '1694.io' });
  expect(logo).toHaveAttribute('viewBox', '0 0 325.64 338.092');
  expect(logo.parentElement).toHaveAttribute('data-theme', 'dark');
  expect(logo.parentElement?.style.getPropertyValue('--accent')).toBe(
    '#FFFFFF',
  );
  expect(
    screen.getByText('Cardano Voltaire Governance & Treasury Explorer'),
  ).toBeVisible();
  expect(
    screen.getByText(
      'An independent public record. Not affiliated with GovTool.',
    ),
  ).toBeVisible();
});

test('Explore has the decided order, destinations and distinct proposal labels', () => {
  view();
  const explore = within(screen.getByRole('navigation', { name: 'Explore' }));
  expect(explore.getAllByRole('link').map((a) => a.textContent)).toEqual([
    'DReps',
    'Off-chain proposals',
    'On-chain actions',
    'Surveys & Polls',
    'Analytics',
    'Pulse',
    'About DReps',
    'CIP-1694',
    'Governance action types',
    'AI agents',
    'API',
    'MBOs & Groups',
    'Cardano Entities',
    "What we're building",
    'Sitemap',
  ]);
  const expected = config.footerExploreLinks.filter(
    ({ key }) => key !== 'notes',
  );
  expect(
    explore.getAllByRole('link').map((a) => a.getAttribute('href')),
  ).toEqual(expected.map(({ href }) => `/en${href}`));
  for (const [name, href] of [
    ['Off-chain proposals', '/cardano-governance-proposals'],
    ['On-chain actions', '/cardano-governance-actions'],
    ['Surveys & Polls', '/cardano-governance-surveys'],
    ['MBOs & Groups', '/cardano-mbos-groups'],
    ['Cardano Entities', '/cardano-treasury-funded-entities'],
  ])
    expect(explore.getByRole('link', { name })).toHaveAttribute(
      'href',
      `/en${href}`,
    );
  expect(
    screen.queryByRole('link', { name: 'Proposals' }),
  ).not.toBeInTheDocument();
  expect(document.querySelector('a[href$="/proposals"]')).toBeNull();
});

test.each(Object.keys(translations) as Array<keyof typeof translations>)(
  '%s messages label every group and localize internal links in both Notes states',
  (locale) => {
    for (const enabled of [false, true]) {
      flags.notes = enabled;
      view(locale);
      const messages = translations[locale].footer;
      for (const key of ['explore', 'elsewhere', 'project'] as const)
        expect(
          screen.getByRole('navigation', { name: messages[key] }),
        ).toBeInTheDocument();
      const links = within(
        screen.getByRole('navigation', { name: messages.explore }),
      ).getAllByRole('link');
      const expected = config.footerExploreLinks.filter(
        ({ key }) => key !== 'notes' || enabled,
      );
      expect(links.map((link) => link.textContent)).toEqual(
        expected.map(({ key }) => messages[key]),
      );
      expect(links.map((link) => link.getAttribute('href'))).toEqual(
        expected.map(({ href }) => `/${locale}${href}`),
      );
      expect(screen.getByText(messages.siteLine)).toBeVisible();
      expect(screen.getByText(messages.independence)).toBeVisible();
      cleanup();
    }
  },
);

test('all external destinations use safe new tabs and a decorative arrow', () => {
  view();
  expect(screen.getByRole('link', { name: 'GovTool' })).toHaveAttribute(
    'href',
    'https://preview.gov.tools/',
  );
  const external = screen
    .getAllByRole('link')
    .filter((a) => a.getAttribute('target') === '_blank');
  expect(external).toHaveLength(6);
  for (const a of external) {
    expect(a).toHaveAttribute('rel', 'noopener noreferrer');
    expect(a.querySelector('[aria-hidden="true"]')).toHaveTextContent('↗');
    expect(a.getAttribute('href')).toMatch(/^https:\/\//);
  }
  for (const a of screen.getAllByRole('link'))
    expect(a.getAttribute('href')).not.toMatch(/^(#|$)/);
});

test('GovTool links to the configured network host', () => {
  view();
  expect(screen.getByRole('link', { name: 'GovTool' })).toHaveAttribute(
    'href',
    'https://preview.gov.tools/',
  );
});

test('footer navigation has no automated accessibility violations', async () => {
  const { container } = view();
  await expectNoAxeViolations(container);
});

test('Cardano Entities uses the treasury-funded address', () => {
  view();
  expect(
    screen.getByRole('link', { name: 'Cardano Entities' }),
  ).toHaveAttribute('href', '/en/cardano-treasury-funded-entities');
});

test.each(Object.keys(translations) as (keyof typeof translations)[])(
  'shows the deployed release and build across from the independence line in %s',
  (locale) => {
    window[DOCUMENT_PUBLIC_ENV_GLOBAL] = {
      releaseVersion: 'v2.55.0',
      buildNumber: '45999',
    };
    view(locale);
    const release = screen.getByText(/v2\.55\.0.*45999/);
    expect(release).toBeVisible();
    const independence = screen.getByText(
      translations[locale].footer.independence,
    );
    expect(independence.nextElementSibling).toBe(release);
    expect(screen.getByRole('contentinfo').textContent).toMatch(/45999$/);
  },
);

test.each([{}, { releaseVersion: 'v2.55.0' }, { buildNumber: '45999' }])(
  'leaves the release out when the deployment did not set it: %j',
  (env) => {
    window[DOCUMENT_PUBLIC_ENV_GLOBAL] = env;
    view();
    const independence = screen.getByText(en.footer.independence);
    expect(independence.nextElementSibling).toBeNull();
  },
);
