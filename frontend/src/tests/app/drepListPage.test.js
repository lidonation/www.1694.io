import { beforeEach, test, expect, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider, createTranslator } from 'next-intl';
import DRepListPage, { generateMetadata } from '@/app/[locale]/dreps/list/page';
import { DirectoryResults } from '@/components/directory/DirectoryResults';
import DirectoryLayout from '@/components/directory/DirectoryLayout';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';

vi.mock('next/navigation', async (original) => ({
  ...(await original()),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/components/votingCenter/useVotingCenter', () => ({
  useGovernanceSession: () => ({ data: null, isPending: false }),
}));
vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ isPending: true }),
}));
vi.mock('next-intl/server', () => ({
  getTranslations: async ({ locale, namespace }) =>
    createTranslator({
      locale,
      messages: locale === 'de' ? de : en,
      namespace,
    }),
}));
vi.mock('@/services/requests/getDirectoryPage', () => ({
  getDirectoryPage: vi.fn(async () => null),
}));
vi.mock('@/navigation', () => ({
  Link: ({ href, children, ...props }) => (
    <a href={`/de${href}`} {...props}>
      {children}
    </a>
  ),
}));
vi.mock('@/components/directory/DirectoryFigures', () => ({
  DirectoryFigures: () => <div data-testid="figures" />,
}));
vi.mock('@/components/molecules/DirectoryToolbar', () => ({
  default: () => <div data-testid="toolbar" />,
}));
vi.mock('@/components/directory/DirectoryResults', () => ({
  DirectoryResults: vi.fn(({ state }) => (
    <div
      data-testid="table"
      data-page={state.page}
      data-query={state.query}
      data-sort={state.sort}
      data-order={state.order}
    />
  )),
}));
async function page(locale = 'en', search = {}) {
  return (
    <DirectoryLayout>
      {await DRepListPage({
        params: Promise.resolve({ locale }),
        searchParams: Promise.resolve(search),
      })}
    </DirectoryLayout>
  );
}
beforeEach(() => vi.clearAllMocks());
test('localized frame has one H1, exact board lead, overview link, shared breadcrumbs and ordered named slots', async () => {
  let container;
  await act(async () => {
    ({ container } = render(
      <NextIntlClientProvider locale="en" messages={en}>
        {await page()}
      </NextIntlClientProvider>,
    ));
  });
  expect(screen.getByRole('heading', { level: 1, name: 'DReps' })).toHaveClass(
    'type-title-xl',
  );
  expect(
    screen.getByText(
      'Delegated representatives vote on governance actions with the voting power delegated to them. Compare them here, open a profile to read their record, then delegate from the profile.',
    ),
  ).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'What is a DRep?' })).toHaveAttribute(
    'href',
    '/de/dreps',
  );
  const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' });
  expect(within(crumbs).getByRole('link', { name: 'Home' })).toHaveAttribute(
    'href',
    '/de/',
  );
  expect(within(crumbs).getByText('DReps')).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(
    [...container.querySelectorAll('[data-directory-slot]')].map(
      (n) => n.dataset.directorySlot,
    ),
  ).toEqual(['governance-figures', 'discovery-toolbar', 'directory-results']);
  expect(
    within(
      container.querySelector('[data-directory-slot="governance-figures"]'),
    ).getByTestId('figures'),
  ).toBeInTheDocument();
  expect(await screen.findByTestId('table')).toHaveAttribute('data-page', '1');
  expect(screen.getByTestId('table')).toHaveAttribute(
    'data-sort',
    'voting_power',
  );
  expect(screen.getByTestId('table')).toHaveAttribute('data-order', 'desc');
});
test('the directory frame and results fallback render before search params resolve', async () => {
  const { promise: searchParams, resolve } = Promise.withResolvers();
  const content = await DRepListPage({
    params: Promise.resolve({ locale: 'en' }),
    searchParams,
  });
  let container;
  await act(async () => {
    ({ container } = render(
      <NextIntlClientProvider locale="en" messages={en}>
        <DirectoryLayout>{content}</DirectoryLayout>
      </NextIntlClientProvider>,
    ));
  });
  const heading = screen.getByRole('heading', { level: 1, name: 'DReps' });
  const toolbar = screen.getByTestId('toolbar');
  const results = container.querySelector(
    '[data-directory-slot="directory-results"]',
  );
  expect(within(results).getByRole('status')).toHaveTextContent(
    'Loading DReps…',
  );
  expect(within(results).queryByTestId('table')).not.toBeInTheDocument();

  await act(async () =>
    resolve({ s: 'ada', page: '3', sort: 'votes', order: 'asc' }),
  );
  const table = await within(results).findByTestId('table');
  expect(table).toHaveAttribute('data-page', '3');
  expect(table).toHaveAttribute('data-query', 'ada');
  expect(table).toHaveAttribute('data-sort', 'votes');
  expect(table).toHaveAttribute('data-order', 'asc');
  expect(screen.getByRole('heading', { level: 1 })).toBe(heading);
  expect(screen.getByTestId('toolbar')).toBe(toolbar);
  expect(within(results).queryByRole('status')).not.toBeInTheDocument();
});
test('a direct page link announces its page while rows are pending', async () => {
  const { promise, resolve } = Promise.withResolvers();
  const rows = DirectoryResults.getMockImplementation();
  DirectoryResults.mockImplementation(() => {
    throw promise;
  });
  try {
    await act(async () => {
      render(
        <NextIntlClientProvider locale="en" messages={en}>
          {await page('en', { page: '3' })}
        </NextIntlClientProvider>,
      );
    });
    expect(screen.getByRole('status')).toHaveTextContent('Loading page 3…');
  } finally {
    DirectoryResults.mockImplementation(rows);
    await act(async () => resolve());
  }
});
test('German body and metadata use the same locale and a trusted canonical', async () => {
  await act(async () => {
    render(
      <NextIntlClientProvider locale="de" messages={de}>
        {await page('de')}
      </NextIntlClientProvider>,
    );
  });
  expect(
    screen.getByRole('link', { name: 'Was ist ein DRep?' }),
  ).toHaveAttribute('href', '/de/dreps');
  const meta = await generateMetadata({
    params: Promise.resolve({ locale: 'de' }),
    searchParams: Promise.resolve({ utm_source: 'https://evil.example' }),
  });
  expect(meta.description).toContain('Delegierte Vertreter');
  expect(meta.title).not.toBe(en.directory?.metaTitle);
  expect(meta.alternates.canonical).toBe('https://www.1694.io/de/dreps/list');
  expect(meta.robots).toMatchObject({ index: true, follow: true });
});
test.each([
  [{ page: '3' }, '?page=3', true],
  [
    { on_chain: 'inactive', page: '2', gclid: 'x' },
    '?on_chain=inactive&page=2',
    false,
  ],
  [{ s: 'https://evil.example' }, '?s=https%3A%2F%2Fevil.example', false],
  [
    { s: 'ada', sort: 'votes', order: 'asc' },
    '?s=ada&sort=votes&order=asc',
    false,
  ],
  [{ sort: 'votes', order: 'asc', page: '2' }, '?page=2', true],
])(
  'metadata for %o keeps the state in its canonical and indexes only plain pages',
  async (search, query, index) => {
    const meta = await generateMetadata({
      params: Promise.resolve({ locale: 'en' }),
      searchParams: Promise.resolve(search),
    });
    expect(meta.alternates.canonical).toBe(
      `https://www.1694.io/en/dreps/list${query}`,
    );
    if (index) {
      expect(meta.alternates.languages.ja).toBe(
        `https://www.1694.io/ja/dreps/list${query}`,
      );
    } else {
      expect(meta.alternates.languages).toBeUndefined();
    }
    expect(meta.robots).toEqual({ index, follow: true });
  },
);
