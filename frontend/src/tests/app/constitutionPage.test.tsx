import { constitutionEpochDate } from '@/lib/constitutionReader';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { locales, type Locale } from '@/constants/locales';
import Loading from '@/app/[locale]/learn/cardano-governance-constitution/loading';
import { getLocaleMessages } from '@/i18n/messages';
import history from '../../../cypress/fixtures/constitution/mainnet-matched.json';
import Page from '@/app/[locale]/learn/cardano-governance-constitution/page';
import { ConstitutionComparisonPage } from '@/components/constitution/ConstitutionComparisonPage';
import { getConstitutionHistory } from '@/services/requests/getConstitutionHistory';
import { getConstitutionComparison } from '@/services/requests/getConstitutionComparison';
import { getConstitutionText } from '@/services/requests/getConstitutionText';
import { constitutionHistorySchema } from '@/lib/constitutionHistory';
import { expectNoAxeViolations } from '../components/ui/helpers';

vi.mock('@/services/requests/getConstitutionHistory', () => ({
  getConstitutionHistory: vi.fn(),
}));
vi.mock('@/services/requests/getConstitutionComparison', () => ({
  getConstitutionComparison: vi.fn(),
}));
vi.mock('@/services/requests/getConstitutionText', () => ({
  getConstitutionText: vi.fn(),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: async ({ locale }: { locale: Locale }) =>
    createTranslator({ locale, messages: await getLocaleMessages(locale) }),
}));
const preference = vi.hoisted(() => ({ governanceActionView: '1694' }));
vi.mock('@/hooks/usePreferences', () => ({
  usePreferences: () => ({ preferences: preference }),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => '/en/learn/cardano-governance-constitution',
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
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
      {await Page({
        params: Promise.resolve({ locale }),
        searchParams: Promise.resolve({ version }),
      })}
    </NextIntlClientProvider>,
  );
}

test.each([undefined, 'nope'])(
  'renders the confirmed version for %s',
  async (version) => {
    await show(version);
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
  ['en', 'Cardano Constitution', 'Read this version: Interim Constitution'],
  ['de', 'Cardano-Verfassung', 'Diese Version lesen: Interim Constitution'],
  ['sw', 'Katiba ya Cardano', 'Soma toleo hili: Interim Constitution'],
  ['vi', 'Hiến pháp Cardano', 'Đọc phiên bản này: Interim Constitution'],
  ['ja', 'Cardano憲法', 'このバージョンを読む：Interim Constitution'],
  ['zh', 'Cardano 宪法', '阅读此版本：Interim Constitution'],
] as const)(
  'renders %s chrome while keeping original content English',
  async (locale, title, readName) => {
    await show(undefined, locale);
    expect(
      screen.getByRole('heading', { name: title, level: 1 }),
    ).toBeVisible();
    for (const text of ['Original words', 'ARTICLE I', 'Section 1']) {
      expect(screen.getByText(text).closest('[lang]')).toHaveAttribute(
        'lang',
        'en',
      );
    }
    const name = within(screen.getByRole('link', { name: readName })).getByText(
      'Interim Constitution',
    );
    expect(name).toHaveAttribute('lang', 'en');
    const epochStart = constitutionEpochDate('mainnet', 609);
    const date = new Intl.DateTimeFormat(locale, {
      dateStyle: 'long',
      timeZone: 'UTC',
    }).format(epochStart);
    expect(
      screen.getAllByText((text) => text.includes(date)).length,
    ).toBeGreaterThan(0);
  },
);

test.each([
  ['2.3', 'This version was not ratified'],
  ['interim', 'You are reading the Interim Constitution'],
  ['1.0', 'You are reading a replaced version'],
])('shows the notice for %s', async (version, notice) => {
  await show(version);
  if (version === 'interim') {
    const name = within(screen.getByText('You are reading the')).getByText(
      'Interim Constitution',
    );
    expect(name).toHaveAttribute('lang', 'en');
    expect(name.parentElement).toHaveTextContent(notice);
  } else {
    expect(screen.getByText(notice)).toBeVisible();
  }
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

const picker = (name: 'From' | 'To') =>
  screen.getByRole('combobox', { name: new RegExp(`^${name}`) });
const compareLink = () => screen.getByRole('link', { name: 'Compare' });
function press(element: Element, key: string) {
  act(() => {
    fireEvent.keyDown(element, { key });
  });
}
// A browser turns Enter on a native button into a click; jsdom does not.
function pressEnterOn(trigger: HTMLElement) {
  act(() => {
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.click(trigger);
  });
}

test('Compare two versions starts on the version in force against the one it replaced', async () => {
  await show();
  expect(picker('From')).toHaveTextContent('Cardano Constitution 1 (v1.0)');
  expect(picker('From')).toHaveTextContent('Replaced');
  expect(picker('From')).toHaveTextContent('Epochs 542 to 608');
  expect(picker('To')).toHaveTextContent('Cardano Constitution 2 (v2.4)');
  expect(picker('To')).toHaveTextContent('Since epoch 609');
  expect(compareLink()).toHaveAttribute(
    'href',
    '/en/learn/cardano-governance-constitution?from=1.0&to=2.4',
  );
});

test('a picker opens with Enter, moves with the arrows, chooses with Enter and returns focus', async () => {
  await show();
  const from = picker('From');
  expect(from).toHaveAttribute('aria-haspopup', 'listbox');
  expect(from).toHaveAttribute('aria-expanded', 'false');
  from.focus();
  pressEnterOn(from);
  expect(from).toHaveAttribute('aria-expanded', 'true');
  const list = screen.getByRole('listbox');
  const options = within(list).getAllByRole('option');
  expect(options.map((option) => option.textContent)).toEqual([
    expect.stringContaining(
      'Cardano Constitution 2 (v2.4)In forceSince epoch 609',
    ),
    expect.stringContaining('Constitution v2.3Not ratifiedEpochs 586 to 593'),
    expect.stringContaining('Constitution v2.0Not ratifiedEpochs 574 to 581'),
    expect.stringContaining(
      'Cardano Constitution 1 (v1.0)ReplacedEpochs 542 to 608',
    ),
    expect.stringContaining(
      'Interim ConstitutionInterim, replacedEpochs 507 to 541',
    ),
  ]);
  expect(options[3]).toHaveAttribute('aria-selected', 'true');
  await waitFor(() => expect(options[3]).toHaveFocus());
  press(options[3], 'ArrowDown');
  expect(options[4]).toHaveFocus();
  press(options[4], 'Home');
  expect(options[0]).toHaveFocus();
  press(options[0], 'End');
  expect(options[4]).toHaveFocus();
  press(options[4], 'ArrowUp');
  press(options[3], 'ArrowUp');
  expect(options[2]).toHaveFocus();
  press(options[2], 'Enter');
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  expect(from).toHaveFocus();
  expect(from).toHaveTextContent('Constitution v2.0');
  expect(compareLink()).toHaveAttribute(
    'href',
    '/en/learn/cardano-governance-constitution?from=2.0&to=2.4',
  );
});

test('Escape closes a picker without choosing and focus returns to it', async () => {
  await show();
  const to = picker('To');
  to.focus();
  pressEnterOn(to);
  const options = within(screen.getByRole('listbox')).getAllByRole('option');
  await waitFor(() => expect(options[0]).toHaveFocus());
  press(options[0], 'ArrowDown');
  press(options[1], 'Escape');
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  expect(to).toHaveFocus();
  expect(to).toHaveTextContent('Cardano Constitution 2 (v2.4)');
});

test('Swap exchanges From and To', async () => {
  await show();
  fireEvent.click(screen.getByRole('button', { name: 'Swap' }));
  expect(picker('From')).toHaveTextContent('Cardano Constitution 2 (v2.4)');
  expect(picker('To')).toHaveTextContent('Cardano Constitution 1 (v1.0)');
  expect(compareLink()).toHaveAttribute(
    'href',
    '/en/learn/cardano-governance-constitution?from=2.4&to=1.0',
  );
});

test('with the ledger unconfirmed, Compare asks for both versions and focuses the first unchosen picker (spec 13 §7.1 item 3)', async () => {
  vi.mocked(getConstitutionHistory).mockResolvedValue(
    constitutionHistorySchema.parse({
      ...history,
      ledgerStatus: 'unavailable',
      ledgerConstitution: null,
      inForceVersionId: null,
    }),
  );
  await show();
  for (const name of ['From', 'To'] as const) {
    expect(picker(name)).toHaveTextContent('Choose a version');
    expect(picker(name)).toHaveTextContent('Any version in the history');
  }
  const compare = screen.getByRole('button', { name: 'Compare' });
  fireEvent.click(compare);
  expect(picker('From')).toHaveFocus();
  expect(compare).toHaveAccessibleDescription(
    'Choose a version in From and in To.',
  );
  const from = picker('From');
  pressEnterOn(from);
  const options = within(screen.getByRole('listbox')).getAllByRole('option');
  expect(options[0]).toHaveTextContent('Status not confirmed');
  expect(options[0]).toHaveTextContent('Entered force in epoch 609');
  await waitFor(() => expect(options[0]).toHaveFocus());
  press(options[0], 'ArrowDown');
  press(options[1], 'Enter');
  fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
  expect(picker('To')).toHaveFocus();
  pressEnterOn(picker('To'));
  const second = within(screen.getByRole('listbox')).getAllByRole('option');
  await waitFor(() => expect(second[0]).toHaveFocus());
  press(second[0], 'Enter');
  expect(compareLink()).toHaveAttribute(
    'href',
    '/en/learn/cardano-governance-constitution?from=2.3&to=2.4',
  );
});

test('the page has no automated accessibility violations with a picker open', async () => {
  await show();
  pressEnterOn(picker('From'));
  expect(screen.getByRole('listbox')).toBeVisible();
  // The app shell's landmarks are not rendered here, so scan the section, itself a region.
  await expectNoAxeViolations(
    screen
      .getByRole('heading', { name: 'Version history', level: 2 })
      .closest('section')!,
  );
});

function guardrails() {
  return screen
    .getByRole('heading', { name: 'Guardrails', level: 2 })
    .closest('section')!;
}

test('Guardrails shows the script in full, what it checks and what it leaves to people (spec 13 §5)', async () => {
  vi.mocked(getConstitutionText).mockResolvedValue({
    textCheck: 'match',
    textSource: 'ipfs.2lovelaces.com',
    text: {
      ...document,
      parts: [
        ...document.parts,
        {
          slug: 'appendix-i',
          title: 'APPENDIX I: CARDANO BLOCKCHAIN GUARDRAILS',
          label: 'Appendix I',
          sections: [],
        },
      ],
    },
  });
  await show();
  const section = within(guardrails());
  expect(
    section.getByText(/^Guardrails are limits that the constitution sets/),
  ).toBeVisible();
  expect(
    section.getByRole('heading', { name: 'The guardrails script', level: 3 }),
  ).toBeVisible();
  expect(
    section.getByText(history.versions[0].guardrailsScriptHash),
  ).toBeVisible();
  expect(
    section.getByText(
      'The same script since epoch 507. Every version of the constitution has kept it.',
    ),
  ).toBeVisible();
  for (const [name, items] of [
    ['Checked by the script', 2],
    ['Left to voters and the Constitutional Committee', 3],
  ] as const) {
    const heading = section.getByRole('heading', { name, level: 3 });
    expect(heading.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(
      within(heading.parentElement!).getAllByRole('listitem'),
    ).toHaveLength(items);
  }
  expect(
    section.getByText(
      'Treasury withdrawals: the script lets them through without checks',
    ),
  ).toBeVisible();
  expect(
    section.getByRole('link', { name: 'Read Appendix I' }),
  ).toHaveAttribute('href', '#appendix-i');
  const source = section.getByRole('link', { name: /^Script on GitHub/ });
  expect(source).toHaveAttribute(
    'href',
    'https://github.com/IntersectMBO/cardano-constitution/tree/3d4c0d9cc76ee4a4b02cc9742bd4d92bc408ffe2/cardano-constitution-1',
  );
  expect(source).toHaveAttribute('target', '_blank');
});

test('copies the guardrails script hash and announces it', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  try {
    await show();
    const section = within(guardrails());
    fireEvent.click(
      section.getByRole('button', { name: 'Copy the script hash' }),
    );
    expect(
      await section.findByText('Copied', { selector: '[role=status]' }),
    ).toBeVisible();
    expect(writeText).toHaveBeenCalledWith(
      history.versions[0].guardrailsScriptHash,
    );
  } finally {
    if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
});

test('without Appendix I in the text, Guardrails links only to the script', async () => {
  await show('interim');
  const section = within(guardrails());
  expect(
    section.queryByRole('link', { name: 'Read Appendix I' }),
  ).not.toBeInTheDocument();
  expect(
    section.getByRole('link', { name: /^Script on GitHub/ }),
  ).toBeVisible();
});

test('Guardrails is left out while the ledger is unconfirmed and no version is chosen (spec 13 §7.1 item 1)', async () => {
  vi.mocked(getConstitutionHistory).mockResolvedValue(
    constitutionHistorySchema.parse({
      ...history,
      ledgerStatus: 'unavailable',
      ledgerConstitution: null,
      inForceVersionId: null,
    }),
  );
  await show();
  expect(
    screen.queryByRole('heading', { name: 'Guardrails' }),
  ).not.toBeInTheDocument();
});

test('loads the ordered pair instead of reading a single constitution', async () => {
  vi.mocked(getConstitutionText).mockClear();
  const from = {
    ...constitutionHistorySchema.parse(history).versions[3],
    textCheck: 'match' as const,
    textSource: null,
  };
  const to = {
    ...constitutionHistorySchema.parse(history).versions[0],
    textCheck: 'match' as const,
    textSource: null,
  };
  vi.mocked(getConstitutionComparison).mockResolvedValueOnce({
    from,
    to,
    state: 'no_differences',
    sections: [],
    unavailable: [],
    changeCount: 0,
    counts: { changed: 0, added: 0, removed: 0, moved: 0 },
  });
  render(
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={await getLocaleMessages('en')}
    >
      {await Page({
        params: Promise.resolve({ locale: 'en' }),
        searchParams: Promise.resolve({
          from: '1.0',
          to: '2.4',
          version: '2.3',
        }),
      })}
    </NextIntlClientProvider>,
  );
  expect(getConstitutionComparison).toHaveBeenCalledWith('1.0', '2.4');
  expect(getConstitutionText).not.toHaveBeenCalled();
  expect(
    screen.getByText('These two versions have the same text'),
  ).toBeVisible();
  expect(screen.getByText(from.anchor.hash)).toBeVisible();
  expect(screen.getByText(to.anchor.hash)).toBeVisible();
});

test('an incomplete comparison explains how to choose versions with a titled notice', async () => {
  render(
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={await getLocaleMessages('en')}
    >
      <ConstitutionComparisonPage pair={{ from: null, to: null }} />
    </NextIntlClientProvider>,
  );
  const notice = screen
    .getByText('Choose a From and a To version to start the comparison.')
    .closest('[role="status"]');
  expect(notice).toHaveTextContent('Choose versions to compare');
  const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
  expect(within(crumbs).getByText('Learn')).toBeInTheDocument();
});

test('a compared hash mismatch keeps both the notice title and original-check instruction', async () => {
  const versions = constitutionHistorySchema.parse(history).versions;
  const result = {
    from: { ...versions[3], textCheck: 'mismatch' as const, textSource: null },
    to: { ...versions[0], textCheck: 'match' as const, textSource: null },
    state: 'compared' as const,
    sections: [],
    unavailable: [],
    changeCount: 0,
    counts: { changed: 0, added: 0, removed: 0, moved: 0 },
  };
  render(
    <NextIntlClientProvider
      locale="en"
      timeZone="UTC"
      messages={await getLocaleMessages('en')}
    >
      <ConstitutionComparisonPage
        pair={{ from: '1.0', to: '2.4' }}
        result={result}
      />
    </NextIntlClientProvider>,
  );
  const notice = screen
    .getByText(
      'At least one text does not match its on-chain anchor hash. Check the original before relying on this comparison.',
    )
    .closest('[role="status"]');
  expect(notice).toHaveTextContent('Text does not match its anchor');
});

test.each([
  ['an unfetchable side', 'unavailable', 'We cannot compare these versions'],
  ['the same text', 'no_differences', 'These two versions have the same text'],
] as const)(
  'keeps the comparison notice for %s valid HTML, so the server markup hydrates',
  async (_, state, title) => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const versions = constitutionHistorySchema.parse(history).versions;
    const side = (index: number, textCheck: 'match' | 'unreachable') => ({
      ...versions[index],
      textCheck,
      textSource: null,
    });
    vi.mocked(getConstitutionComparison).mockResolvedValueOnce({
      from: side(3, state === 'unavailable' ? 'unreachable' : 'match'),
      to: side(0, 'match'),
      state,
      sections: [],
      unavailable: state === 'unavailable' ? ['from'] : [],
      changeCount: 0,
      counts: { changed: 0, added: 0, removed: 0, moved: 0 },
    });
    render(
      <NextIntlClientProvider
        locale="en"
        timeZone="UTC"
        messages={await getLocaleMessages('en')}
      >
        {await Page({
          params: Promise.resolve({ locale: 'en' }),
          searchParams: Promise.resolve({ from: '1.0', to: '2.4' }),
        })}
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(title)).toBeVisible();
    // A comparison without its texts never replaces a good saved copy.
    expect(window.document.querySelector('[data-offline-copy]') !== null).toBe(
      state !== 'unavailable',
    );
    expect(errors.mock.calls.flat().join(' ')).not.toMatch(
      /cannot (contain|be a descendant)/,
    );
    errors.mockRestore();
  },
);
