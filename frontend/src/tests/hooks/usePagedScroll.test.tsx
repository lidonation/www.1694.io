import { test, expect, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { usePagedScroll } from '@/hooks/usePagedScroll';

test('native scroll pagination preserves both directions and suppresses duplicate edge requests', () => {
  const next = vi.fn();
  const onScroll = vi.fn();
  function Scroller({ rows, down = true }: { rows: number; down?: boolean }) {
    const ref = usePagedScroll<HTMLDivElement>({
      next,
      rowCount: rows,
      hasMore: { up: true, down },
      onScroll,
    });
    return <div ref={ref} data-testid="scroll" />;
  }
  const { rerender } = render(<Scroller rows={5} />);
  const element = screen.getByTestId('scroll');
  Object.defineProperties(element, {
    scrollHeight: { value: 500 },
    clientHeight: { value: 200 },
  });
  element.scrollTop = 300;
  fireEvent.scroll(element);
  fireEvent.scroll(element);
  expect(next.mock.calls).toEqual([['down']]);
  expect(onScroll).toHaveBeenCalledWith(element);
  element.scrollTop = 0;
  fireEvent.scroll(element);
  expect(next.mock.calls).toEqual([['down'], ['up']]);
  rerender(<Scroller rows={10} down={false} />);
  element.scrollTop = 300;
  fireEvent.scroll(element);
  expect(next).toHaveBeenCalledTimes(2);
  rerender(<Scroller rows={10} />);
  fireEvent.scroll(element);
  expect(next).toHaveBeenLastCalledWith('down');
  expect(next).toHaveBeenCalledTimes(3);
});
