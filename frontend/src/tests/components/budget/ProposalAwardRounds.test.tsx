import { beforeEach, expect, test, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axios from '@/services/axiosInstance';
import { ProposalAwardRounds } from '@/components/budget/ProposalAwardRounds';
import { lump } from '../../fixtures/cycleSummary';
import { expectNoAxeViolations, renderUi } from '../ui/helpers';
import { wholeText } from '@/tests/utils/wholeText';
vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));
beforeEach(() => {
  vi.mocked(axios.get).mockImplementation(async (path) => ({
    data: {
      ...lump,
      cycle: String(path).includes('round-2') ? 'round-2' : 'round-1',
    },
  }));
});
function view() {
  return renderUi(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ProposalAwardRounds
        group="cardano-builder-dao"
        groupName="DAO"
        overallReports={[
          {
            metric: 'distributed',
            sourceName: 'Website total',
            url: 'https://example.com/total',
            readAt: '2026-11-19',
            value: '11.1 M ADA across 34 proposals',
            note: 'Group wording',
          },
        ]}
      />
    </QueryClientProvider>,
  );
}
test('canonical round summaries retain per-source figures, differences and a complete-only chain sum', async () => {
  const { container } = view();
  expect(
    await screen.findAllByText(wholeText('The two differ by ₳ 1.00.')),
  ).toHaveLength(2);
  const both = screen.getByText('Both rounds').parentElement!;
  expect(within(both).getByText('₳ 11,082,672.00')).toBeInTheDocument();
  expect(
    within(both).getByText(/11.1 M ADA across 34 proposals/),
  ).toBeInTheDocument();
  expect(both).toHaveTextContent('Sum of the two chain round totals');
  await expectNoAxeViolations(container);
});
test('an unavailable round never becomes a zero or a partial both-round total', async () => {
  vi.mocked(axios.get).mockImplementation(async (path) => {
    if (String(path).includes('round-2')) throw new Error('Unavailable');
    return { data: lump };
  });
  view();
  await screen.findByText(wholeText('The two differ by ₳ 1.00.'));
  const both = screen.getByText('Both rounds').parentElement!;
  expect(within(both).getByText('Not imported yet')).toBeInTheDocument();
  expect(within(both).queryByText('₳ 5,541,336.00')).not.toBeInTheDocument();
  expect(
    within(both).getByText(/11.1 M ADA across 34 proposals/),
  ).toBeInTheDocument();
});
