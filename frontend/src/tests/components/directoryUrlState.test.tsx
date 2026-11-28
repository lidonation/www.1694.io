import { beforeEach, expect, test, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import DRepListFilters from '@/components/molecules/DRepListFilters';
import ListSort from '@/components/molecules/ListSort';
import DRepFilterChips from '@/components/atoms/DRepFilterChips';

const navigation = vi.hoisted(() => ({ params: '', replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(navigation.params),
  usePathname: () => '/en/dreps/list',
  useRouter: () => ({ replace: navigation.replace }),
}));
vi.mock('@/hooks/useIsClient', () => ({ useIsClient: () => true }));
const options = [
  {
    category: 'Voting power',
    options: [{ label: 'Low to high', value: 'voting_power-asc' }],
  },
];
beforeEach(() => {
  navigation.params = '';
  navigation.replace.mockClear();
  localStorage.clear();
  localStorage.setItem(
    'drep_filters',
    JSON.stringify({ on_chain: 'inactive' }),
  );
  localStorage.setItem(
    'drep_sort',
    JSON.stringify({ sort: 'votes', order: 'asc' }),
  );
});
test('an empty URL never restores device filters or sort or rewrites the URL', () => {
  render(
    <>
      <DRepListFilters />
      <ListSort tableType="DReps" sortOptions={options} />
    </>,
  );
  expect(navigation.replace).not.toHaveBeenCalled();
});
test('filter, sort and chip interactions only write the URL, not saved device state', () => {
  const write = vi.spyOn(Storage.prototype, 'setItem');
  const remove = vi.spyOn(Storage.prototype, 'removeItem');
  navigation.params = 's=lovelace&page=3&on_chain=active';
  const { unmount } = render(<DRepListFilters />);
  fireEvent.click(screen.getByRole('button', { name: 'Filter Sort' }));
  fireEvent.click(screen.getByLabelText('Inactive'));
  expect(navigation.replace).toHaveBeenLastCalledWith(
    '/en/dreps/list?s=lovelace&page=1&on_chain=inactive',
  );
  unmount();
  const sort = render(<ListSort tableType="DReps" sortOptions={options} />);
  fireEvent.click(screen.getByRole('button', { name: 'Arrows Sort' }));
  fireEvent.click(screen.getByLabelText('Low to high'));
  expect(navigation.replace).toHaveBeenLastCalledWith(
    '/en/dreps/list?s=lovelace&page=1&on_chain=active&sort=voting_power&order=asc',
  );
  sort.unmount();
  render(<DRepFilterChips />);
  fireEvent.click(screen.getByTestId('CancelIcon'));
  expect(navigation.replace).toHaveBeenLastCalledWith(
    '/en/dreps/list?s=lovelace&page=1',
  );
  expect(write).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
  write.mockRestore();
  remove.mockRestore();
});
