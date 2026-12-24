import { screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { Link } from '@/components/ui/Link';
import { expectNoAxeViolations, renderUi } from './helpers';

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/en',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

describe('Link', () => {
  test('an internal link keeps the locale and the underline', () => {
    renderUi(<Link href="/dreps">Check again</Link>);
    const link = screen.getByRole('link', { name: 'Check again' });
    expect(link).toHaveAttribute('href', '/en/dreps');
    expect(link).not.toHaveAttribute('target');
    expect(link).toHaveClass(
      'type-label',
      'text-action-primary',
      'underline',
      'ui-focus:outline-2',
      'ui-focus:outline-offset-2',
      'ui-focus:outline-focus-ring',
    );
  });

  test('an external link shows ↗ and opens a new tab with rel=noopener', () => {
    renderUi(
      <Link href="https://github.com/cardano-foundation/CIPs" external>
        Read on GitHub
      </Link>,
    );
    const link = screen.getByRole('link', {
      name: /^Read on GitHub ?\(opens in a new tab\)$/,
    });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  test('arrow draws the trailing arrow without changing the name', () => {
    renderUi(
      <Link href="/dreps/list" arrow>
        Browse all DReps
      </Link>,
    );
    const link = screen.getByRole('link', { name: 'Browse all DReps' });
    expect(link.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  test('a standalone link is a 24px target; one in a sentence keeps the line height', () => {
    renderUi(
      <>
        <Link href="/dreps">Standalone</Link>
        <Link href="https://gov.tools" external>
          Standalone external
        </Link>
        <p>
          See{' '}
          <Link inline href="/dreps">
            the list
          </Link>{' '}
          or{' '}
          <Link inline href="https://gov.tools" external>
            GovTool
          </Link>
          .
        </p>
      </>,
    );
    const link = (name: RegExp) => screen.getByRole('link', { name });
    expect(link(/^Standalone$/)).toHaveClass('min-h-6');
    expect(link(/^Standalone external/)).toHaveClass('min-h-6');
    for (const name of [/^the list$/, /^GovTool/]) {
      expect(link(name)).not.toHaveClass('min-h-6');
      expect(link(name)).not.toHaveAttribute('inline');
    }
  });

  test('is reachable by keyboard', () => {
    renderUi(<Link href="/dreps">Check again</Link>);
    const link = screen.getByRole('link', { name: 'Check again' });
    link.focus();
    expect(link).toHaveFocus();
  });

  test.each([
    [
      'internal',
      <Link key="a" href="/dreps">
        Check again
      </Link>,
    ],
    [
      'arrow',
      <Link key="b" href="/dreps/list" arrow>
        Browse all DReps
      </Link>,
    ],
    [
      'external',
      <Link key="c" href="https://gov.tools" external>
        GovTool
      </Link>,
    ],
    [
      'focus preview',
      <Link key="d" href="/dreps" data-preview="focus">
        Check again
      </Link>,
    ],
  ])('%s has no axe violations', async (_, ui) => {
    const { container } = renderUi(ui);
    await expectNoAxeViolations(container);
  });
});
