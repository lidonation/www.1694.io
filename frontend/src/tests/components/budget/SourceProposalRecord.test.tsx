import { screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { SourceProposalRecord } from '@/components/budget/SourceProposalRecord';
import { getActionProposal } from '@/services/requests/getActionProposal';
import axios from '@/services/axiosInstance';
import { renderUi, expectNoAxeViolations } from '../ui/helpers';
vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<object>()),
  usePathname: () => '/en/cardano-governance-proposals/record',
}));
const missing = {
  availability: 'not published',
  reason: 'No payments published',
};
const record = {
  id: 'a'.repeat(64) + '#0',
  title: 'A source-backed proposal',
  group: { slug: 'intersect', name: 'Intersect' },
  cycle: { slug: 'round-1', label: 'Round 1' },
  requested: { availability: 'measured', value: 100, unit: 'ADA' },
  awarded: { availability: 'measured', value: 90, unit: 'ADA' },
  paid: missing,
};
test('reads an encoded chain identity, never NaN or a URL fragment', async () => {
  vi.mocked(axios.get).mockResolvedValue({ data: { record } });
  await getActionProposal(record.id);
  expect(axios.get).toHaveBeenLastCalledWith(
    `/actions-proposals/records/${'a'.repeat(64)}%230`,
  );
});
test('source record title, group, amounts and explicit unavailable figure open as a read-only proposal', async () => {
  const { container } = renderUi(
    <SourceProposalRecord record={record} loading={false} error={false} />,
  );
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    record.title,
  );
  expect(
    screen.getByRole('link', { name: 'Back to proposals' }),
  ).toHaveAttribute(
    'href',
    '/en/cardano-governance-proposals?group=intersect&cycle=round-1',
  );
  expect(screen.getByText('Requested')).toBeVisible();
  expect(screen.getByText('Not published')).toBeVisible();
  expect(screen.queryByText(/Respond to Poll/)).toBeNull();
  await expectNoAxeViolations(container);
});
test.each([true, false])(
  'no fabricated facts while unavailable (loading=%s)',
  (loading) => {
    renderUi(
      <SourceProposalRecord
        record={undefined}
        loading={loading}
        error={!loading}
      />,
    );
    expect(screen.queryByText(record.title)).toBeNull();
    expect(
      screen.getByText(
        loading
          ? 'Loading proposal…'
          : 'This proposal record could not be loaded.',
      ),
    ).toBeVisible();
  },
);

test('source records show the full cycle mandate in the aside; absent mandate has no aside or heading', async () => {
  const { mandate } = await import('../../fixtures/mandate');
  const { container, unmount } = renderUi(
    <SourceProposalRecord
      record={{ ...record, mandateAction: mandate }}
      loading={false}
      error={false}
    />,
  );
  expect(screen.getByRole('complementary')).toContainElement(
    screen.getByRole('heading', { name: 'Mandate action' }),
  );
  expect(container.querySelectorAll('[data-tally-bar]')).toHaveLength(3);
  unmount();
  renderUi(
    <SourceProposalRecord
      record={{ ...record, mandateAction: null }}
      loading={false}
      error={false}
    />,
  );
  expect(screen.queryByRole('heading', { name: 'Mandate action' })).toBeNull();
  expect(screen.queryByRole('complementary')).toBeNull();
});
