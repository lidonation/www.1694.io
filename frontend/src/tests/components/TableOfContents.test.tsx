import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import TableOfContents from '@/components/molecules/table-of-contents';

test('streamed heading replacements do not let detached nodes steal the current section', async () => {
  const sections = document.createElement('div');
  sections.innerHTML =
    '<h2 id="document">Document</h2><h2 id="ongoing-workstreams">Ongoing workstreams</h2><h2 id="history">History</h2>';
  document.body.append(sections);
  const rect = vi
    .spyOn(Element.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: Element) {
      const explicitTop = this.getAttribute('data-top');
      const top = !this.isConnected
        ? 0
        : explicitTop !== null
          ? Number(explicitTop)
          : this.id === 'history'
            ? 1200
            : this.id === 'ongoing-workstreams'
              ? 112
              : -400;
      return new DOMRect(
        0,
        top,
        this.isConnected ? 100 : 0,
        this.isConnected ? 28 : 0,
      );
    });
  const view = render(
    <TableOfContents
      label="Contents"
      headings={[
        { id: 'document', text: 'Document', depth: 2 },
        { id: 'ongoing-workstreams', text: 'Ongoing workstreams', depth: 2 },
        { id: 'history', text: 'History', depth: 2 },
      ]}
    />,
  );
  try {
    const ongoing = screen.getByRole('link', { name: 'Ongoing workstreams' });
    expect(ongoing).toHaveAttribute('aria-current', 'location');
    const old = sections.querySelector('#history')!;
    old.replaceWith(old.cloneNode(true));
    await act(async () => {
      fireEvent.scroll(window);
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
    });
    expect(ongoing).toHaveAttribute('aria-current', 'location');
    expect(screen.getByRole('link', { name: 'History' })).not.toHaveAttribute(
      'aria-current',
    );
    const current = sections.querySelector('#ongoing-workstreams')!;
    const moved = current.cloneNode(true) as HTMLElement;
    moved.dataset.top = '900';
    await act(async () => {
      current.replaceWith(moved);
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
    });
    expect(screen.getByRole('link', { name: 'Document' })).toHaveAttribute(
      'aria-current',
      'location',
    );
  } finally {
    view.unmount();
    rect.mockRestore();
    sections.remove();
  }
});
