import { expect, test } from 'vitest';
import { render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { DirectoryResultCount } from '@/components/atoms/DirectoryResultCount';
import { parseDirectoryState } from '@/lib/directory';
import en from '../../../messages/en.json';

function Count({ params = {}, totalItems = 1204, unavailable = false }) {
  return (
    <NextIntlClientProvider locale="en" messages={en}>
      <DirectoryResultCount
        state={parseDirectoryState(params)}
        totalItems={totalItems}
        unavailable={unavailable}
      />
    </NextIntlClientProvider>
  );
}
test.each([
  [{}, 1204, '1,204 DReps'],
  [{ on_chain: 'active' }, 37, '37 DReps match'],
  [{ s: 'lovelace', campaign: 'claimed' }, 2, '2 DReps match “lovelace”'],
  [{ s: 'absent' }, 0, '0 DReps match “absent”'],
  [{}, 1, '1 DRep'],
])(
  'count uses the response total with search taking precedence over filters',
  (params, totalItems, text) => {
    const { container } = render(
      <Count params={params} totalItems={totalItems} />,
    );
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(container.querySelector('[aria-live="polite"]')).toHaveAttribute(
      'aria-atomic',
      'true',
    );
  },
);
test('count region survives page, sort and filter changes even when the total is unchanged', () => {
  const { container, rerender } = render(<Count />);
  const region = container.querySelector('[aria-live]');
  let before = region.textContent;
  for (const params of [
    { page: '2' },
    { page: '2', s: 'ada' },
    { page: '2', s: 'ada', sort: 'votes' },
    { page: '2', s: 'ada', sort: 'votes', order: 'asc' },
    { page: '2', s: 'ada', sort: 'votes', order: 'asc', campaign: 'claimed' },
    { page: '2', s: 'ada', sort: 'votes', order: 'asc', campaign: 'unclaimed' },
  ]) {
    rerender(<Count params={params} />);
    expect(container.querySelector('[aria-live]')).toBe(region);
    expect(region.textContent).not.toBe(before);
    before = region.textContent;
  }
});
test('an outage never invents a zero result count', () => {
  render(<Count unavailable />);
  expect(screen.getByText('We could not load the DReps')).toBeInTheDocument();
  expect(screen.queryByText('1,204 DReps')).not.toBeInTheDocument();
});
