import { fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { locales, type Locale } from '@/constants/locales';
import Loading from '@/app/[locale]/learn/cardano-governance-constitution/loading';
import { getLocaleMessages } from '@/i18n/messages';
import history from '../../../cypress/fixtures/constitution/mainnet-matched.json';
import Page from '@/app/[locale]/learn/cardano-governance-constitution/page';
import { getConstitutionHistory } from '@/services/requests/getConstitutionHistory';
import { getConstitutionText } from '@/services/requests/getConstitutionText';
import { constitutionHistorySchema } from '@/lib/constitutionHistory';

vi.mock('@/services/requests/getConstitutionHistory', () => ({
  getConstitutionHistory: vi.fn(),
}));
vi.mock('@/services/requests/getConstitutionText', () => ({
  getConstitutionText: vi.fn(),
}));
const preference = vi.hoisted(() => ({ governanceActionView: '1694' }));
vi.mock('@/hooks/usePreferences', () => ({
  usePreferences: () => ({ preferences: preference }),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => '/en/learn/cardano-governance-constitution',
  useRouter: () => ({ refresh: vi.fn() }),
}));

const document = {
  title: null,
  parts: [
    {
      slug: 'article-i',
      title: 'ARTICLE I',
      label: 'Article I',
      sections: [
        {
          slug: 'article-i-section-1',
          title: 'Section 1',
          blocks: [{ type: 'paragraph' as const, text: 'Original words' }],
        },
      ],
    },
  ],
};

beforeEach(() => {
  preference.governanceActionView = '1694';
  vi.mocked(getConstitutionHistory).mockResolvedValue(
    constitutionHistorySchema.parse(history),
  );
  vi.mocked(getConstitutionText).mockResolvedValue({
    textCheck: 'match',
    textSource: 'ipfs.2lovelaces.com',
    text: document,
  });
});

async function show(version?: string, locale: Locale = 'en') {
  render(
    <NextIntlClientProvider
      locale={locale}
      timeZone="UTC"
      messages={await getLocaleMessages(locale)}
    >
      {await Page({ searchParams: Promise.resolve({ version }) })}
    </NextIntlClientProvider>,
  );
}

test.each([undefined, 'nope'])(
  'renders the confirmed version for %s',
  async (version) => {
    await show(version, 'de');
    expect(
      screen.getByRole('heading', { name: 'Version in force' }),
    ).toBeVisible();
    expect(screen.getByText('In force since epoch 609')).toBeVisible();
    expect(
      screen.getByRole('heading', { name: 'ARTICLE I', level: 3 }),
    ).toHaveAttribute('id', 'article-i');
    expect(
      screen.getByRole('heading', { name: 'Section 1', level: 4 }),
    ).toBeVisible();
    expect(
      screen.getByText('Original words').closest('[lang]'),
    ).toHaveAttribute('lang', 'en');
    expect(
      within(
        screen.getByRole('navigation', { name: 'On this page' }),
      ).getByRole('link', { name: 'Article I' }),
    ).toHaveAttribute('href', '#article-i');
    expect(
      screen.getByRole('link', { name: 'Compare with the version before' }),
    ).toHaveAttribute('href', expect.stringContaining('?from=1.0&to=2.4'));
  },
);

test.each([
  ['2.3', 'This version was not ratified'],
  ['interim', 'You are reading the Interim Constitution'],
  ['1.0', 'You are reading a replaced version'],
])('shows the notice for %s', async (version, notice) => {
  await show(version);
  expect(screen.getByText(notice)).toBeVisible();
  expect(screen.getByRole('heading', { name: 'This version' })).toBeVisible();
  expect(
    screen.getByRole('link', { name: 'Compare with the version in force' }),
  ).toHaveAttribute('href', expect.stringContaining(`?from=${version}&to=2.4`));
  if (version === 'interim')
    expect(
      screen.getByText('None. It was set at the Conway hard fork.'),
    ).toBeVisible();
});

test('shows mismatched text with a danger notice', async () => {
  vi.mocked(getConstitutionText).mockResolvedValue({
    textCheck: 'mismatch',
    textSource: 'ipfs.2lovelaces.com',
    text: document,
  });
  await show();
  expect(screen.getByRole('alert')).toHaveTextContent(
    'The text does not match its hash',
  );
  expect(screen.getByText('Original words')).toBeVisible();
});

test('keeps the anchors when text is unreachable', async () => {
  vi.mocked(getConstitutionText).mockResolvedValue({
    textCheck: 'unreachable',
    textSource: null,
    text: null,
  });
  await show();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible();
  expect(
    screen.getAllByRole('link', { name: /Open the original/ }).at(-1),
  ).toHaveAttribute('href', expect.stringContaining('ipfs.2lovelaces.com'));
  expect(
    screen.getByRole('heading', { name: 'Version history', level: 2 }),
  ).toHaveAttribute('id', 'version-history');
  expect(
    screen.getByRole('heading', { name: 'Guardrails', level: 2 }),
  ).toHaveAttribute('id', 'guardrails');
});

test.each(locales.variants)(
  'preserves the English text and names in %s',
  async (locale) => {
    await show(undefined, locale);
    expect(
      screen.getByText('Original words').closest('[lang]'),
    ).toHaveAttribute('lang', 'en');
    expect(
      screen
        .getAllByText('Cardano Constitution 2 (v2.4)')
        .every((node) => node.lang === 'en'),
    ).toBe(true);
  },
);

test.each(['1694', 'govtool', 'adastat'])(
  'honors the %s governance action preference',
  async (view) => {
    preference.governanceActionView = view;
    await show();
    const id = history.versions[0].actionId!;
    const href = screen.getByTitle(id).closest('a')?.getAttribute('href');
    expect(href).toMatch(
      view === '1694'
        ? /^\/en\/cardano-governance-actions\//
        : view === 'govtool'
          ? /gov\.tools/
          : /adastat\.net/,
    );
  },
);

test('copies the complete hash and announces success', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  try {
    await show();
    fireEvent.click(
      screen.getByRole('button', { name: 'Copy the document hash' }),
    );
    expect(
      await screen.findByText('Copied', { selector: '[role=status]' }),
    ).toBeVisible();
    expect(writeText).toHaveBeenCalledWith(history.versions[0].anchor.hash);
  } finally {
    if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
});

test('keeps the title while loading', async () => {
  render(
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={await getLocaleMessages('en')}
    >
      <Loading />
    </NextIntlClientProvider>,
  );
  expect(
    screen.getByRole('heading', { name: 'Cardano Constitution', level: 1 }),
  ).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent(
    'Loading the constitution…',
  );
});

test('does not guess a current version if the ledger is unavailable', async () => {
  vi.mocked(getConstitutionHistory).mockResolvedValue(
    constitutionHistorySchema.parse({
      ...history,
      ledgerStatus: 'unavailable',
      ledgerConstitution: null,
      inForceVersionId: null,
    }),
  );
  vi.mocked(getConstitutionText).mockClear();
  await show();
  expect(
    screen.queryByText('In force since epoch 609'),
  ).not.toBeInTheDocument();
  expect(
    screen.getByText("Current version couldn't be verified."),
  ).toBeVisible();
  expect(getConstitutionText).not.toHaveBeenCalled();
});

test('does not skip a heading level when a text has no part titles', async () => {
  vi.mocked(getConstitutionText).mockResolvedValue({
    textCheck: 'match',
    textSource: 'ipfs.2lovelaces.com',
    text: {
      title: null,
      parts: [
        {
          slug: 'text',
          title: null,
          label: 'Text',
          sections: [
            {
              slug: 'text-1',
              title: '1. Scope',
              blocks: [
                { type: 'heading', level: 1, text: 'Detail' },
                { type: 'paragraph', text: 'Original words' },
              ],
            },
          ],
        },
      ],
    },
  });
  await show();
  expect(
    screen.getByRole('heading', { name: '1. Scope', level: 3 }),
  ).toHaveAttribute('id', 'text-1');
  expect(
    screen.getByRole('heading', { name: 'Detail', level: 4 }),
  ).toBeVisible();
});

function historyItems() {
  const section = screen
    .getByRole('heading', { name: 'Version history', level: 2 })
    .closest('section')!;
  return within(section)
    .getAllByRole('listitem')
    .filter((item) => item.querySelector('h3'));
}

test('Version history lists the five versions newest first with their status and epochs (spec 13 §4)', async () => {
  await show();
  const items = historyItems();
  expect(
    items.map((item) => within(item).getByRole('heading', { level: 3 })),
  ).toEqual(
    [
      'Cardano Constitution 2 (v2.4)',
      'Constitution v2.3',
      'Constitution v2.0',
      'Cardano Constitution 1 (v1.0)',
      'Interim Constitution',
    ].map((name) => expect.objectContaining({ textContent: name, lang: 'en' })),
  );
  const expected = [
    ['In force', 'In force since epoch 609, January 24, 2026.'],
    [
      'Not ratified',
      'Proposed in epoch 586. Expired in epoch 593 without being ratified.',
    ],
    [
      'Not ratified',
      'Proposed in epoch 574. Expired in epoch 581 without being ratified.',
    ],
    ['Replaced', 'In force from epoch 542 to epoch 608.'],
    [
      'Interim, replaced',
      'In force from epoch 507, when the Conway hard fork began governance on chain, to epoch 541. It had no governance action.',
    ],
  ];
  items.forEach((item, index) => {
    const [badge, line] = expected[index];
    expect(within(item).getByText(badge)).toBeVisible();
    expect(within(item).getByText(line)).toBeVisible();
    const hash = history.versions[index].anchor.hash;
    expect(within(item).getByTitle(hash)).toHaveTextContent(
      `${hash.slice(0, 10)}…${hash.slice(-6)}`,
    );
  });
  expect(within(items[4]).getByText('No governance action')).toBeVisible();
  expect(
    within(items[4]).queryByRole('link', { name: /^Governance action/ }),
  ).not.toBeInTheDocument();
  expect(items[0]).toHaveAttribute('aria-current', 'true');
  expect(items[0]).toHaveClass('bg-surface-sunken');
  expect(
    within(items[0]).getByText('You are reading this version'),
  ).toBeVisible();
  expect(
    within(items[0]).queryByRole('link', { name: /^Read this version/ }),
  ).not.toBeInTheDocument();
  expect(
    within(items[0]).queryByRole('link', {
      name: /^Compare with the version in force/,
    }),
  ).not.toBeInTheDocument();
  for (const item of items.slice(1))
    expect(item).not.toHaveAttribute('aria-current');
});

test('the repeated links of Version history name their version', async () => {
  await show('2.3');
  const items = historyItems();
  const names = items.flatMap((item) =>
    within(item)
      .getAllByRole('link')
      .map((link) => link.textContent),
  );
  expect(new Set(names).size).toBe(names.length);
  expect(
    screen.getByRole('link', {
      name: 'Read this version: Cardano Constitution 2 (v2.4)',
    }),
  ).toHaveAttribute('href', '/en/learn/cardano-governance-constitution');
  expect(
    screen.getByRole('link', {
      name: 'Read this version: Interim Constitution',
    }),
  ).toHaveAttribute(
    'href',
    '/en/learn/cardano-governance-constitution?version=interim',
  );
  expect(
    screen.getByRole('link', {
      name: 'Compare with the version in force: Cardano Constitution 1 (v1.0)',
    }),
  ).toHaveAttribute(
    'href',
    '/en/learn/cardano-governance-constitution?from=1.0&to=2.4',
  );
  expect(
    screen.getByRole('link', { name: 'Governance action: Constitution v2.0' }),
  ).toHaveAttribute(
    'href',
    `/en/cardano-governance-actions/${history.versions[2].actionId}`,
  );
  expect(items[1]).toHaveAttribute('aria-current', 'true');
  expect(
    within(items[1]).getByText('You are reading this version'),
  ).toBeVisible();
});

test('a version whose text cannot be fetched keeps its row with Text unavailable', async () => {
  vi.mocked(getConstitutionText).mockResolvedValue({
    textCheck: 'unreachable',
    textSource: null,
    text: null,
  });
  await show('1.0');
  const items = historyItems();
  expect(items).toHaveLength(5);
  expect(within(items[3]).getByText('Text unavailable')).toBeVisible();
  for (const item of [...items.slice(0, 3), items[4]])
    expect(
      within(item).queryByText('Text unavailable'),
    ).not.toBeInTheDocument();
});

test.each(['unavailable', 'unmatched'] as const)(
  'Version history claims nothing in force while the ledger is %s (spec 13 §7.1 item 2)',
  async (ledgerStatus) => {
    vi.mocked(getConstitutionHistory).mockResolvedValue(
      constitutionHistorySchema.parse({
        ...history,
        ledgerStatus,
        ledgerConstitution:
          ledgerStatus === 'unavailable'
            ? null
            : { ...history.ledgerConstitution, guardrailsScriptHash: null },
        inForceVersionId: null,
      }),
    );
    await show();
    const items = historyItems();
    expect(within(items[0]).getByText('Status not confirmed')).toBeVisible();
    expect(
      within(items[0]).getByText(
        'Entered force in epoch 609, January 24, 2026.',
      ),
    ).toBeVisible();
    expect(screen.queryByText('In force')).not.toBeInTheDocument();
    for (const item of items) {
      expect(item).not.toHaveAttribute('aria-current');
      expect(
        within(item).getByRole('link', { name: /^Read this version/ }),
      ).toBeVisible();
    }
    expect(
      screen.queryByRole('link', {
        name: /^Compare with the version in force/,
      }),
    ).not.toBeInTheDocument();
  },
);
