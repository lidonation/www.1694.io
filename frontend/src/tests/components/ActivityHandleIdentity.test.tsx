import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { ActivityDRepIdentity } from '@/components/timeline/ActivityHandleIdentity';
import { TimelineDelegationBundle } from '@/components/timeline/TimelineEntry';
import { resetVisibleAdaHandleCache } from '@/hooks/useVisibleAdaHandle';
import { renderUi } from './ui/helpers';

vi.mock('@/navigation', () => ({
  Link: ({ children, ...props }: React.ComponentProps<'a'>) => (
    <a {...props}>{children}</a>
  ),
}));
vi.mock('@/hooks/useShowAdaHandles', () => ({
  getShowAdaHandles: () => true,
  useShowAdaHandles: () => true,
}));
vi.mock('@/constants/urls', async (original) => ({
  ...(await original<typeof import('@/constants/urls')>()),
  CONFIGURED_NETWORK: 'mainnet',
}));

const checked = (handle: string) => ({
  handle,
  kind: 'handle',
  checkedAt: '2026-12-18T12:00:00Z',
});
function setupLookup() {
  vi.useFakeTimers();
  resetVisibleAdaHandleCache();
  const visible = new Map<Element, () => void>();
  const fetcher = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetcher);
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      private target?: Element;
      constructor(private callback: IntersectionObserverCallback) {}
      observe(target: Element) {
        this.target = target;
        visible.set(target, () =>
          this.callback(
            [{ target, isIntersecting: true } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver,
          ),
        );
      }
      disconnect() {
        if (this.target) visible.delete(this.target);
      }
    },
  );
  return {
    visible,
    fetcher,
    async intersect() {
      await act(async () => {
        visible.forEach((show) => show());
        await vi.advanceTimersByTimeAsync(25);
      });
    },
  };
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('named and unnamed DReps fill their original slots without replacing their links or IDs', async () => {
  const lookup = setupLookup();
  const named = `drep1${'a'.repeat(53)}`;
  const unnamed = `drep1${'b'.repeat(53)}`;
  lookup.fetcher.mockResolvedValue(
    Response.json({
      results: {
        [named]: checked('ada'),
        [unnamed]: checked('grace'),
      },
      pending: [],
    }),
  );
  const { container } = renderUi(
    <>
      <ActivityDRepIdentity
        id={named}
        name="Ada Lovelace"
        fallback="No name provided"
        rowKey="a"
      />
      <ActivityDRepIdentity
        id={unnamed}
        fallback="No name provided"
        rowKey="b"
      />
    </>,
  );
  const slots = [...container.querySelectorAll('[data-activity-handle-slot]')];
  const links = screen.getAllByRole('link');
  expect(slots).toHaveLength(2);
  expect(screen.getByText('No name provided')).toBeVisible();
  const name = screen.getByText('Ada Lovelace');
  expect(name).toHaveAttribute('translate', 'no');
  expect(name).toHaveAttribute('lang', '');
  expect(lookup.fetcher).not.toHaveBeenCalled();
  await lookup.intersect();
  expect(lookup.fetcher).toHaveBeenCalledTimes(1);
  expect(screen.getAllByRole('link')).toEqual(links);
  expect(
    within(slots[0] as HTMLElement).getByText('ADA Handle $ada'),
  ).toBeInTheDocument();
  expect(
    within(slots[1] as HTMLElement).getByText('ADA Handle $grace'),
  ).toBeInTheDocument();
  expect(screen.queryByText('No name provided')).toBeNull();
  expect(screen.getAllByRole('button', { name: /Copy DRep ID/ })).toHaveLength(
    2,
  );
});

test('collapsed bundle members unsubscribe and reject late results without leaking into reopened rows', async () => {
  const lookup = setupLookup();
  const address = 'stake1first';
  const second = 'stake1second';
  let finish!: (response: Response) => void;
  lookup.fetcher.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  lookup.fetcher.mockResolvedValueOnce(
    Response.json({ results: { [second]: checked('second') }, pending: [] }),
  );
  const items = [address, second].map((stake_address, i) => ({
    id: `row-${i}`,
    type: 'delegation',
    timestamp: '2026-12-18T12:00:00Z',
    stake_address,
  }));
  renderUi(
    <TimelineDelegationBundle
      entry={{ id: 'group', type: 'bundled_delegations', items }}
    />,
  );
  const open = screen.getByRole('button', { name: 'Show all 2' });
  expect(lookup.visible.size).toBe(0);
  fireEvent.click(open);
  await lookup.intersect();
  expect(
    JSON.parse(String(lookup.fetcher.mock.calls[0][1]?.body)).addresses,
  ).toEqual(expect.arrayContaining([address, second]));
  fireEvent.click(screen.getByRole('button', { name: 'Show fewer' }));
  expect(lookup.visible.size).toBe(0);
  fireEvent.click(open);
  await lookup.intersect();
  await act(async () =>
    finish(
      Response.json({ results: { [address]: checked('late') }, pending: [] }),
    ),
  );
  expect(screen.queryByText('ADA Handle $late')).toBeNull();
  const row = screen.getByText('ADA Handle $second').closest('li')!;
  expect(within(row).getByRole('link', { name: /stake1second/ })).toBeVisible();
  expect(within(row).queryByRole('link', { name: /stake1first/ })).toBeNull();
});
