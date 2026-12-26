import { Component, type ReactNode } from 'react';
import { test, expect, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { LocaleFonts } from '@/assets/fonts/LocaleFonts';

// Webpack gives the app this version; the package entry hides load errors.
vi.mock('next/dynamic', async () => ({
  default: (await import('next/dist/shared/lib/app-dynamic')).default,
}));
vi.mock('next/font/google', () => {
  throw new Error('Loading chunk failed');
});

class GlobalError extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render = () => (this.state.failed ? <p>Crashed</p> : this.props.children);
}

// The layout renders the fonts above every error boundary it has, so an error
// here would replace the whole page.
test.each(['ja', 'zh'])(
  '%s keeps the page when its font script fails to load',
  async (locale) => {
    render(
      <GlobalError>
        <LocaleFonts locale={locale} />
        <p>Page</p>
      </GlobalError>,
    );
    await act(async () => {
      await import(`../../assets/fonts/${locale}.tsx`).catch(() => {});
    });
    expect(await screen.findByText(/Page|Crashed/)).toHaveTextContent('Page');
  },
);
