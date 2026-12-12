import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import ClientAnalyticsWrapper from '@/components/analytics/ClientAnalyticsWrapper';

const FATHOM_SRC = 'https://cdn.usefathom.com/script.js';

vi.mock('next/navigation', () => ({ usePathname: () => '/en' }));

// Resolve next/dynamic's client-only import as a lazy component.
vi.mock('next/dynamic', async () => {
  const React = await import('react');
  return {
    default: (
      load: () => Promise<
        { default: React.ComponentType } | React.ComponentType
      >,
    ) => {
      const Lazy = React.lazy(async () => {
        const loaded = await load();
        return 'default' in loaded ? loaded : { default: loaded };
      });
      return function Dynamic() {
        return (
          <React.Suspense fallback={null}>
            <Lazy />
          </React.Suspense>
        );
      };
    },
  };
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

test('loads Fathom analytics with the configured site id', async () => {
  vi.stubEnv('NEXT_PUBLIC_FATHOM_ENVIRONMENT_ID', 'site-id');
  render(<ClientAnalyticsWrapper />);

  await waitFor(() =>
    expect(
      document.querySelector(`script[src="${FATHOM_SRC}"]`),
    ).toHaveAttribute('data-site', 'site-id'),
  );
});
