import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { test, expect, vi } from 'vitest';
import { CycleFiguresRegion } from '@/components/budget/CycleFigures';
import { chartSample } from '@/tests/fixtures/cycleFigures';
import axiosInstance from '@/services/axiosInstance';
import messages from '../../../../messages/en.json';
vi.mock('@/services/axiosInstance', () => ({ default: { get: vi.fn() } }));

test('seeded HTML stays cycle-scoped; failed refresh hides cached marks and a named retry recovers', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const get = vi.mocked(axiosInstance.get);
  get
    .mockRejectedValueOnce(new Error('Source offline'))
    .mockResolvedValue({ data: chartSample.summary });
  render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <QueryClientProvider client={client}>
        <CycleFiguresRegion
          group="sample"
          cycle="2025"
          seed={chartSample}
          groupName="Sample"
        />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Show the cycle figures' }),
  );
  expect(
    screen.getByRole('heading', { name: 'When money moved' }),
  ).toBeVisible();
  expect(get).not.toHaveBeenCalled();
  await client.invalidateQueries({
    queryKey: ['cycle-figures', 'sample', '2025'],
  });
  expect(
    await screen.findByText(/Cycle figures could not be loaded/),
  ).toBeVisible();
  expect(
    screen.queryByRole('heading', { name: 'When money moved' }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry cycle figures' }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Show the cycle figures' }),
  );
  await screen.findByRole('heading', { name: 'When money moved' });
  expect(get).toHaveBeenLastCalledWith(
    '/funding-groups/sample/cycles/2025/summary',
    expect.objectContaining({ signal: expect.any(AbortSignal) }),
  );
  await waitFor(() =>
    expect(
      client.getQueryState(['cycle-figures', 'sample', '2025'])?.status,
    ).toBe('success'),
  );
  client.clear();
});
