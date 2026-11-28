import { beforeEach, expect, test, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import ListSort from '@/components/molecules/ListSort';

const navigation = vi.hoisted(() => ({ params: '', replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(navigation.params),
  usePathname: () => '/en/dreps/list',
  useRouter: () => ({ replace: navigation.replace }),
}));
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
    'drep_sort',
    JSON.stringify({ sort: 'votes', order: 'asc' }),
  );
});
test('an empty URL never restores a device sort or rewrites the URL', () => {
  render(<ListSort tableType="Delegators" sortOptions={options} />);
  expect(navigation.replace).not.toHaveBeenCalled();
});
test('a sort choice only writes the URL, not saved device state', () => {
  const write = vi.spyOn(Storage.prototype, 'setItem');
  const remove = vi.spyOn(Storage.prototype, 'removeItem');
  navigation.params = 's=lovelace&page=3';
  render(<ListSort tableType="Delegators" sortOptions={options} />);
  fireEvent.click(screen.getByRole('button', { name: 'Arrows Sort' }));
  fireEvent.click(screen.getByLabelText('Low to high'));
  expect(navigation.replace).toHaveBeenLastCalledWith(
    '/en/dreps/list?s=lovelace&page=1&sort=voting_power&order=asc',
  );
  expect(write).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
  write.mockRestore();
  remove.mockRestore();
});
