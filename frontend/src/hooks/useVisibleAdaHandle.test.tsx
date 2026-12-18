import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  isLookupIdentifier,
  resetVisibleAdaHandleCache,
  useVisibleAdaHandle,
} from './useVisibleAdaHandle';

vi.mock('@/constants/urls', () => ({
  CONFIGURED_NETWORK: 'preview',
  urls: { baseServerUrl: '/api' },
}));
let show = true;
let session: number | null = 1;
vi.mock('./useShowAdaHandles', () => ({
  useShowAdaHandles: () => show,
  getShowAdaHandles: () => show,
}));
vi.mock('@/auth/sessionState', () => ({ sessionGeneration: () => session }));
vi.mock('@/context/authContext', () => ({
  useAuth: () => ({ isAuthenticated: session !== null }),
}));
const request = vi.fn();
const visible = new Map<Element, (value: boolean) => void>();
const found = {
  handle: 'hopper',
  kind: 'handle',
  checkedAt: '2026-12-18T12:00:00Z',
};
// Rows take short labels; the hook sees a valid Preview stake address.
const addr = (id: string) => `stake_test1${id}`;
function answer(
  results: Record<string, typeof found | null>,
  pending: string[] = [],
) {
  return Response.json({
    results: Object.fromEntries(
      Object.entries(results).map(([id, value]) => [addr(id), value]),
    ),
    pending: pending.map(addr),
  });
}
function Row({
  id,
  page = 1,
  network = 'preview',
}: {
  id: string;
  page?: number;
  network?: 'preview' | 'mainnet';
}) {
  const { ref, result } = useVisibleAdaHandle(addr(id), {
    pageKey: page,
    network,
  });
  return <div ref={ref}>{result?.handle ?? id}</div>;
}
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}
beforeEach(() => {
  vi.useFakeTimers();
  resetVisibleAdaHandleCache();
  show = true;
  session = 1;
  vi.stubGlobal('fetch', request.mockReset());
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(private callback: (entries: unknown[]) => void) {}
      observe(target: Element) {
        visible.set(target, (isIntersecting) =>
          this.callback([{ target, isIntersecting }]),
        );
      }
      unobserve(target: Element) {
        visible.delete(target);
      }
      disconnect() {
        visible.clear();
      }
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  visible.clear();
});

test('batches only visible IDs, fans out duplicates and retries only pending once', async () => {
  const ids = Array.from({ length: 101 }, (_, i) => `id${i}`);
  request
    .mockResolvedValueOnce(answer({ id0: found, id2: null }, ['id1']))
    .mockResolvedValueOnce(answer({}))
    .mockResolvedValueOnce(answer({}, ['id1']));
  render(
    <>
      {[...ids, 'id0', 'offscreen'].map((id, i) => (
        <Row key={i} id={id} />
      ))}
    </>,
  );
  expect(screen.getByText('offscreen')).toBeInTheDocument();
  expect(request).not.toHaveBeenCalled();
  for (const [node, notify] of visible)
    notify(node.textContent !== 'offscreen');
  await advance(20);
  const batches = () =>
    request.mock.calls.map(([, options]) =>
      JSON.parse(options.body).addresses.map((a: string) => a.slice(11)),
    );
  expect(batches()).toEqual([ids.slice(0, 100), ['id100']]);
  expect(screen.getAllByText('hopper')).toHaveLength(2);
  await advance(4999);
  expect(request).toHaveBeenCalledTimes(2);
  await advance(1);
  expect(batches()[2]).toEqual(['id1']);
  await advance(10000);
  expect(request).toHaveBeenCalledTimes(3);
});

test.each(['hide', 'page', 'logout', 'network', 'address'])(
  'ignores a late reply after %s',
  async (change) => {
    const delayed = Promise.withResolvers<Response>();
    request.mockReturnValueOnce(delayed.promise);
    const view = render(<Row id="a" />);
    visible.forEach((notify) => notify(true));
    await advance(20);
    expect(request).toHaveBeenCalledOnce();
    if (change === 'hide') show = false;
    if (change === 'logout') session = null;
    view.rerender(
      <Row
        id={change === 'address' ? 'b' : 'a'}
        page={change === 'page' ? 2 : 1}
        network={change === 'network' ? 'mainnet' : 'preview'}
      />,
    );
    delayed.resolve(answer({ a: found }));
    await advance(6000);
    expect(screen.queryByText('hopper')).toBeNull();
    expect(request).toHaveBeenCalledOnce();
  },
);

test('withdraws pending work when the row leaves the viewport', async () => {
  request.mockResolvedValueOnce(answer({}, ['a']));
  render(<Row id="a" />);
  visible.forEach((notify) => notify(true));
  await advance(20);
  visible.forEach((notify) => notify(false));
  await advance(6000);
  expect(request).toHaveBeenCalledOnce();
});

test('keeps content on failure and checks preferences again before sending', async () => {
  request.mockRejectedValue(new Error('offline'));
  render(<Row id="a" />);
  visible.forEach((notify) => notify(true));
  show = false;
  await advance(20);
  expect(request).not.toHaveBeenCalled();
  visible.forEach((notify) => notify(false));
  show = true;
  visible.forEach((notify) => notify(true));
  await advance(6000);
  expect(request).toHaveBeenCalledOnce();
  expect(screen.getByText('a')).toBeInTheDocument();
});

test('remembers checked answers when a row returns to the viewport', async () => {
  request.mockResolvedValueOnce(answer({ a: found, b: null }));
  render(
    <>
      <Row id="a" />
      <Row id="b" />
    </>,
  );
  visible.forEach((notify) => notify(true));
  await advance(20);
  expect(screen.getByText('hopper')).toBeInTheDocument();
  visible.forEach((notify) => notify(false));
  visible.forEach((notify) => notify(true));
  await advance(6000);
  expect(request).toHaveBeenCalledOnce();
  expect(screen.getByText('hopper')).toBeInTheDocument();
});

test('never sends identifiers the backend would reject for this network', async () => {
  const drep = `drep1${'q'.repeat(53)}`;
  expect(isLookupIdentifier('stake_test1abc', 'preview')).toBe(true);
  expect(isLookupIdentifier('addr_test1abc', 'preview')).toBe(true);
  expect(isLookupIdentifier('stake1abc', 'preview')).toBe(false);
  expect(isLookupIdentifier('stake1abc', 'mainnet')).toBe(true);
  expect(isLookupIdentifier('stake_test1abc', 'mainnet')).toBe(false);
  expect(isLookupIdentifier(drep, 'preview')).toBe(true);
  expect(isLookupIdentifier(`drep1${'q'.repeat(51)}`, 'preview')).toBe(false);
  expect(isLookupIdentifier('Hopper', 'preview')).toBe(false);
  function Raw({ id }: { id: string }) {
    const { ref } = useVisibleAdaHandle(id);
    return <div ref={ref}>{id}</div>;
  }
  request.mockResolvedValue(answer({}));
  render(
    <>
      <Raw id="stake1mainnet" />
      <Raw id=" stake_test1ok " />
    </>,
  );
  visible.forEach((notify) => notify(true));
  await advance(20);
  expect(request).toHaveBeenCalledOnce();
  expect(JSON.parse(request.mock.calls[0][1].body).addresses).toEqual([
    'stake_test1ok',
  ]);
});
