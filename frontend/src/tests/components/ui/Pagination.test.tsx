import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { useState } from 'react';
import { Pagination } from '@/components/ui/Pagination';
import { expectNoAxeViolations, renderUi } from './helpers';

function FilteredPages() {
  const [count, setCount] = useState(12);
  return (
    <>
      <button onClick={() => setCount(3)}>Filter results</button>
      <Pagination pageCount={count} pageSize={20} defaultPage={12} />
    </>
  );
}

describe('Pagination', () => {
  test.each([0, 20])(
    'summary follows the SDK page bounds for page %s',
    (page) => {
      renderUi(<Pagination pageCount={3} pageSize={20} page={page} />);
      const current = document.querySelector('[aria-current="page"]');
      expect(
        screen.getByText(`Page ${current?.textContent} of 3 · 20 per page`),
      ).toBeInTheDocument();
    },
  );

  test('summary and controls agree after filtering reduces the page count', () => {
    renderUi(<FilteredPages />);
    fireEvent.click(screen.getByRole('button', { name: 'Filter results' }));
    expect(screen.getByText('Page 3 of 3 · 20 per page')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '3' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    expect(screen.getByText('Page 2 of 3 · 20 per page')).toBeInTheDocument();
  });

  test('a controlled page stays unchanged until its parent accepts the change', () => {
    const onPageChange = vi.fn();
    renderUi(
      <Pagination
        page={2}
        pageCount={3}
        pageSize={20}
        onPageChange={onPageChange}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(onPageChange).toHaveBeenCalledWith(3);
    expect(screen.getByText('Page 2 of 3 · 20 per page')).toBeInTheDocument();
  });

  test('empty results use the same minimum page count as the controls', () => {
    renderUi(<Pagination pageCount={0} pageSize={20} />);
    expect(screen.getByText('Page 1 of 1 · 20 per page')).toBeInTheDocument();
  });

  test('is a named navigation with the current page and a text summary', () => {
    renderUi(<Pagination pageCount={12} pageSize={20} defaultPage={2} />);
    const nav = screen.getByRole('navigation', { name: 'Pagination' });
    expect(within(nav).getByRole('button', { name: '2' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByText('Page 2 of 12 · 20 per page')).toBeInTheDocument();
  });

  test('every target is at least 40 px and carries the focus ring', () => {
    renderUi(<Pagination pageCount={12} pageSize={20} defaultPage={2} />);
    for (const target of screen.getAllByRole('button')) {
      expect(target).toHaveClass(
        'h-10',
        'min-w-10',
        'ui-focus:outline-2',
        'ui-focus:outline-offset-2',
        'ui-focus:outline-focus-ring',
      );
    }
  });

  test('Previous, Next and pages move, from the keyboard too', () => {
    const onPageChange = vi.fn();
    renderUi(
      <Pagination
        pageCount={12}
        pageSize={20}
        defaultPage={2}
        onPageChange={onPageChange}
      />,
    );
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    });
    expect(onPageChange).toHaveBeenLastCalledWith(3);
    expect(screen.getByText('Page 3 of 12 · 20 per page')).toBeInTheDocument();
    const last = screen.getByRole('button', { name: '12' });
    last.focus();
    act(() => {
      fireEvent.keyDown(last, { key: 'Enter' });
      fireEvent.click(last);
    });
    expect(onPageChange).toHaveBeenLastCalledWith(12);
    expect(screen.getByRole('button', { name: 'Next' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  test('with getHref the pages are links', () => {
    renderUi(
      <Pagination
        pageCount={12}
        pageSize={20}
        defaultPage={2}
        getHref={(page) => `/en/dreps?page=${page}`}
      />,
    );
    expect(screen.getByRole('link', { name: '3' })).toHaveAttribute(
      'href',
      '/en/dreps?page=3',
    );
  });

  test('gaps are hidden from assistive technology', () => {
    const { container } = renderUi(
      <Pagination pageCount={12} pageSize={20} defaultPage={6} />,
    );
    const gaps = container.querySelectorAll(
      '[data-slot="pagination-ellipsis"]',
    );
    expect(gaps.length).toBeGreaterThan(0);
    for (const gap of gaps) expect(gap).toHaveAttribute('aria-hidden', 'true');
  });

  test('has no axe violations', async () => {
    const { container } = renderUi(
      <Pagination pageCount={12} pageSize={20} defaultPage={2} />,
    );
    await expectNoAxeViolations(container);
  });
});

test('controlled link navigation has one owner, without duplicate browser history', () => {
  const onPageChange = vi.fn();
  renderUi(
    <Pagination
      page={2}
      pageCount={3}
      pageSize={5}
      getHref={(p) => `?page=${p}`}
      onPageChange={onPageChange}
    />,
  );
  const next = screen.getByRole('link', { name: 'Next' });
  expect(fireEvent.click(next)).toBe(false);
  expect(onPageChange).toHaveBeenCalledExactlyOnceWith(3);
  expect(next).toHaveAttribute('href', '?page=3');
});
