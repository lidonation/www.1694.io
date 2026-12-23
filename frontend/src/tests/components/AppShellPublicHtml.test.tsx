import { Suspense, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { AppShell } from '@/components/layout/AppShell';

vi.mock('@/components/atoms/Background', () => ({
  Background: ({ children }: { children: ReactNode }) => (
    <Suspense fallback={<div>Decorative fallback</div>}>{children}</Suspense>
  ),
}));
vi.mock('@/components/atoms/Header', () => ({
  Header: () => {
    throw new Promise(() => {});
  },
}));
vi.mock('@/components/reports/ReportProvider', () => ({
  ReportProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock('@/components/layout/FooterWithFeedback', () => ({
  FooterWithFeedback: () => <footer>Footer</footer>,
}));
vi.mock('@/components/layout/Container', () => ({
  Container: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

test('a suspended header or decoration never hides the public main content before hydration', () => {
  const html = renderToString(
    <AppShell>
      <h1>Governance action not found</h1>
    </AppShell>,
  );
  const doc = new DOMParser().parseFromString(html, 'text/html');
  expect(doc.querySelector('main h1')?.textContent).toBe(
    'Governance action not found',
  );
  expect(doc.querySelector('footer')?.textContent).toBe('Footer');
});
