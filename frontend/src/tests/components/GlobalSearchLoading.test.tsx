import { act, fireEvent, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { GlobalSearch } from '@/components/search/GlobalSearch';
import { renderUi } from './ui/helpers';

const code = vi.hoisted(() => ({ fail: (_error: Error) => {} }));
vi.mock('@/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/',
}));
// The search's own code stays on its way until the test ends the wait.
vi.mock(
  '@/lib/globalSearch',
  () => new Promise((_, reject) => (code.fail = reject)),
);

test('the search says it is searching while its code loads, and reports a failed load', async () => {
  renderUi(<GlobalSearch />);
  fireEvent.click(screen.getByRole('button', { name: /Search DReps/ }));
  fireEvent.change(
    await screen.findByRole('combobox', { name: 'Search 1694.io' }),
    { target: { value: 'ada' } },
  );
  const dreps = await screen.findByTestId('global-search-group-drep');
  expect(dreps).toHaveTextContent('Searching');
  // The placeholders come first; the code is asked for after the debounce.
  await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
  await act(async () => code.fail(new Error('offline')));
  expect(await screen.findAllByText(/could not be searched/)).toHaveLength(6);
  expect(screen.getByTestId('global-search-more-drep')).toBeInTheDocument();
});
