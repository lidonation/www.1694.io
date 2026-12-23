import { useRef } from 'react';
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { ProfileNav } from '@/components/dreps/profile/ProfileNav';
import { BackToTop } from '@/components/ui/BackToTop';
import { useStickyAside } from '@/hooks/useStickyAside';
import { stickyTabsHeight } from '@/hooks/useStickyTabs';
import { renderUi } from './ui/helpers';

vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => (
    <a {...props}>{children}</a>
  ),
  useRouter: () => ({ push: vi.fn() }),
}));
afterEach(() => vi.restoreAllMocks());

function Aside() {
  return <aside ref={useStickyAside(true)} data-testid="aside" />;
}

test('the DRep tabs stick, publish their height and push side columns below them', () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    height: 48,
  } as DOMRect);
  const { unmount } = renderUi(
    <>
      <ProfileNav drepId="drep1test" current="timeline" />
      <Aside />
    </>,
  );
  expect(screen.getByRole('navigation')).toHaveClass('sticky', 'top-0');
  expect(stickyTabsHeight()).toBe(48);
  expect(
    screen.getByTestId('aside').style.getPropertyValue('--sticky-aside-top'),
  ).toBe('72px');
  unmount();
  expect(stickyTabsHeight()).toBe(0);
});

function List() {
  const list = useRef<HTMLDivElement>(null);
  return (
    <div ref={list} tabIndex={-1} data-testid="list">
      <BackToTop list={list} inset={50} />
    </div>
  );
}

test('back to top appears once the list is well above the view, then scrolls to it and focuses it', () => {
  let top = 0;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ top, height: 0 }) as DOMRect,
  );
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  renderUi(<List />);
  const name = 'Back to top of list';
  expect(screen.queryByRole('button', { name })).toBeNull();
  top = -2000;
  fireEvent.scroll(window);
  fireEvent.click(screen.getByRole('button', { name }));
  expect(scrollTo).toHaveBeenCalledWith(
    expect.objectContaining({ top: window.scrollY - 2000 - 50 - 16 }),
  );
  expect(screen.getByTestId('list')).toHaveFocus();
});
