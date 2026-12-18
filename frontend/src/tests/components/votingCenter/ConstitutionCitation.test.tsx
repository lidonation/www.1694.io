import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import en from '../../../../messages/en.json';
import { ConstitutionCitation } from '@/components/votingCenter/ConstitutionCitation';

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/services/axiosInstance', () => ({ default: api }));

const hash = 'a'.repeat(64);
const version = {
  id: '2.4',
  anchor: { url: 'ipfs://constitution', hash },
  textCheck: 'match',
  textSource: 'ipfs://constitution',
  text: {
    title: null,
    parts: [
      {
        slug: 'article-ii',
        label: 'Article II',
        title: 'ARTICLE II. GOVERNANCE ACTIONS',
        sections: [
          {
            slug: 'article-ii-section-5',
            title: 'Section 5',
            blocks: [{ type: 'paragraph', text: 'Not this one.' }],
          },
          {
            slug: 'article-ii-section-6',
            title: 'Section 6. Treasury Withdrawals',
            blocks: [
              { type: 'paragraph', text: 'Withdrawals must be audited.' },
            ],
          },
        ],
      },
    ],
  },
};

beforeEach(() => {
  api.get.mockReset();
});

function show() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <ConstitutionCitation
          label="Article II, Section 6.1"
          versionId="2.4"
          from="article-ii-section-6"
          href="/learn/cardano-governance-constitution?version=2.4#article-ii-section-6"
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

test('opens only the cited section in a popup, with a way to the full text', async () => {
  api.get.mockResolvedValue({ data: { ...version } });
  show();
  expect(api.get).not.toHaveBeenCalled();
  fireEvent.click(
    screen.getByRole('button', { name: 'Article II, Section 6.1' }),
  );
  const dialog = await screen.findByRole('dialog');
  expect(
    await within(dialog).findByText('Withdrawals must be audited.'),
  ).toBeVisible();
  expect(within(dialog).queryByText('Not this one.')).not.toBeInTheDocument();
  expect(api.get).toHaveBeenCalledWith(
    '/constitution/versions/2.4',
    expect.anything(),
  );
  expect(
    within(dialog).getByRole('link', {
      name: /Open in the full Constitution/,
    }),
  ).toHaveAttribute(
    'href',
    '/en/learn/cardano-governance-constitution?version=2.4#article-ii-section-6',
  );
});

test('says so when the section cannot be loaded', async () => {
  api.get.mockRejectedValue(new Error('offline'));
  show();
  fireEvent.click(
    screen.getByRole('button', { name: 'Article II, Section 6.1' }),
  );
  expect(
    await screen.findByText(en.votingCenter.checklist.sectionFailed),
  ).toBeVisible();
});

test('warns when the text no longer matches the hash recorded on chain', async () => {
  api.get.mockResolvedValue({ data: { ...version, textCheck: 'mismatch' } });
  show();
  fireEvent.click(
    screen.getByRole('button', { name: 'Article II, Section 6.1' }),
  );
  const dialog = await screen.findByRole('dialog');
  expect(
    await within(dialog).findByText(en.constitution.reader.mismatchT),
  ).toBeVisible();
  expect(
    within(dialog).getByText('Withdrawals must be audited.'),
  ).toBeVisible();
});

test('does not show text the server could not re-read from its anchor', async () => {
  api.get.mockResolvedValue({ data: { ...version, textCheck: 'unreachable' } });
  show();
  fireEvent.click(
    screen.getByRole('button', { name: 'Article II, Section 6.1' }),
  );
  expect(
    await screen.findByText(en.votingCenter.checklist.sectionFailed),
  ).toBeVisible();
  expect(
    screen.queryByText('Withdrawals must be audited.'),
  ).not.toBeInTheDocument();
});

test('citations of the same version share one fetch of its text', async () => {
  api.get.mockResolvedValue({ data: { ...version } });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <ConstitutionCitation
          label="Article II, Section 5"
          versionId="2.4"
          from="article-ii-section-5"
          href="/learn/cardano-governance-constitution?version=2.4#article-ii-section-5"
        />
        <ConstitutionCitation
          label="Article II, Section 6.1"
          versionId="2.4"
          from="article-ii-section-6"
          href="/learn/cardano-governance-constitution?version=2.4#article-ii-section-6"
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Article II, Section 5' }),
  );
  expect(await screen.findByText('Not this one.')).toBeVisible();
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  await vi.waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Article II, Section 6.1' }),
  );
  expect(await screen.findByText('Withdrawals must be audited.')).toBeVisible();
  expect(api.get).toHaveBeenCalledTimes(1);
});
