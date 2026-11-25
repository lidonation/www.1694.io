import { render, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, test, vi } from 'vitest';
import CipReader from '@/components/1694.io/CipReader';
import en from '../../../messages/en.json';

vi.mock('@/hooks/useGetMetricsQuery', () => ({
  useGetMetricsQuery: () => ({ metrics: undefined, isMetricsLoading: false }),
}));

class NoopObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test('loads only the CIP discussion comments, not the unused README', async () => {
  const fetch = vi.fn().mockResolvedValue({ json: async () => [] });
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('IntersectionObserver', NoopObserver);
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <CipReader />
    </NextIntlClientProvider>,
  );
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  expect(fetch).toHaveBeenCalledWith(
    'https://api.github.com/repos/cardano-foundation/CIPs/issues/380/comments',
  );
});
