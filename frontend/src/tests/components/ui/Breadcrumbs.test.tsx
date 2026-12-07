import { screen, within } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { Breadcrumbs } from '@/components/ui/Breadcrumbs';
import { expectNoAxeViolations, renderUi } from './helpers';

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  usePathname: () => '/en',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

const learn = [
  { label: 'Home', href: '/' },
  { label: 'Learn' },
  { label: 'About DReps', href: '/learn/dreps' },
];

describe('Breadcrumbs', () => {
  test('is a named navigation with an ordered list of levels', () => {
    renderUi(<Breadcrumbs items={learn} />);
    const nav = screen.getByRole('navigation', { name: 'Breadcrumb' });
    expect(within(nav).getAllByRole('listitem')).toHaveLength(3);
    expect(within(nav).getByRole('list').tagName).toBe('OL');
  });

  test('a level with no page of its own is plain text, not a link', () => {
    renderUi(<Breadcrumbs items={learn} />);
    expect(
      screen.queryByRole('link', { name: 'Learn' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('Learn')).toHaveClass('text-text-secondary');
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute(
      'href',
      '/en',
    );
  });

  test('the last level is the current page and not a link', () => {
    renderUi(<Breadcrumbs items={learn} />);
    const current = screen.getByText('About DReps');
    expect(current).toHaveAttribute('aria-current', 'page');
    expect(current.closest('a')).toBeNull();
    expect(current).toHaveClass('type-label', 'truncate');
  });

  test('separators are hidden from assistive technology', () => {
    const { container } = renderUi(<Breadcrumbs items={learn} />);
    for (const separator of container.querySelectorAll('[data-separator]')) {
      expect(separator).toHaveAttribute('aria-hidden', 'true');
    }
    expect(container.querySelectorAll('[data-separator]')).toHaveLength(2);
  });

  test('links carry the focus ring', () => {
    renderUi(<Breadcrumbs items={learn} />);
    expect(screen.getByRole('link', { name: 'Home' })).toHaveClass(
      'ui-focus:outline-2',
      'ui-focus:outline-offset-2',
      'ui-focus:outline-focus-ring',
    );
  });

  test('a page with two trails can name each one', () => {
    renderUi(<Breadcrumbs items={learn} label="Note location" />);
    expect(
      screen.getByRole('navigation', { name: 'Note location' }),
    ).toBeInTheDocument();
  });

  test('has no axe violations', async () => {
    const { container } = renderUi(<Breadcrumbs items={learn} />);
    await expectNoAxeViolations(container);
  });
});

test('a crumb hidden on a phone takes the separator after it along', () => {
  renderUi(
    <Breadcrumbs
      items={[
        { label: 'Home', href: '/', hideOnPhone: true },
        { label: 'Review', href: '/review' },
        { label: 'Claims' },
      ]}
    />,
  );
  const [home, review, claims] = screen.getAllByRole('listitem');
  expect(home).toHaveClass('max-md:hidden');
  expect(review.querySelector('[data-separator]')).toHaveClass('max-md:hidden');
  expect(claims.querySelector('[data-separator]')).not.toHaveClass(
    'max-md:hidden',
  );
  expect(screen.getByRole('link', { name: 'Home' })).toBeInTheDocument();
});
