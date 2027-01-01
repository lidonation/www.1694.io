import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { EntityDirectoryPage } from '@/components/entities/EntityDirectoryPage';
import type { NetworkView } from '@/lib/entityNetwork';
import { funderRadius } from '@/lib/networkSizes';
import en from '../../../../../messages/en.json';
import { entity, networkFixture } from '../../../lib/entityNetworkFixture';

const nav = vi.hoisted(() => ({
  current: 'view=network',
  router: { replace: vi.fn(), push: vi.fn() },
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  useSearchParams: () => new URLSearchParams(nav.current),
  usePathname: () => '/en/cardano-treasury-funded-entities',
  useRouter: () => nav.router,
}));
const screenSize = vi.hoisted(() => ({ isMobile: false }));
vi.mock('@/hooks/useScreenDimension', () => ({
  useScreenDimension: () => screenSize,
}));

let deviceAsks = true;
const fetcher = vi.fn<(url: string) => Promise<Response>>();
beforeEach(() => {
  nav.current = 'view=network';
  screenSize.isMobile = false;
  deviceAsks = true;
  delete document.documentElement.dataset.motion;
  vi.clearAllMocks();
  fetcher.mockReset();
  vi.stubGlobal('fetch', fetcher);
  vi.stubGlobal('matchMedia', (media: string) => ({
    media,
    matches: deviceAsks && media.includes('reduced-motion: reduce'),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});
afterEach(() => vi.unstubAllGlobals());

function open(query = 'view=network', view: NetworkView = networkFixture()) {
  nav.current = query;
  fetcher.mockImplementation(async () => Response.json(view));
  const client = new QueryClient();
  const page = () => (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <EntityDirectoryPage initialQuery="other" />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
  const { rerender, container } = render(page());
  return {
    container,
    go(next: string) {
      nav.current = next;
      rerender(page());
    },
  };
}
const picture = () => screen.findByRole('application');
const nodeIds = (container: HTMLElement) =>
  [...container.querySelectorAll<SVGElement>('[data-node]')].map(
    ({ dataset }) => dataset.node,
  );
const lastPush = () => nav.router.push.mock.lastCall?.[0];

test('the address opens the picture with every linked node, from one request', async () => {
  const { container } = open();
  expect(await picture()).toHaveAccessibleName(
    /6 funding sources and 1 person.*The list has the same facts/,
  );
  expect(fetcher).toHaveBeenCalledOnce();
  expect(fetcher.mock.lastCall?.[0]).toMatch(/\/entities\/network$/);
  expect(nodeIds(container).toSorted()).toEqual(
    networkFixture()
      .nodes.map(({ id }) => id)
      .filter((id) => id !== 'entity:quiet')
      .toSorted(),
  );
  expect(
    [...container.querySelectorAll<SVGElement>('[data-line]')]
      .filter((line) => line.getAttribute('d'))
      .map(({ dataset }) => dataset.line),
  ).toEqual(['received', 'administered', 'related', 'role']);
  expect(
    screen.getByRole('heading', {
      name: '1 entity has no award or link on record',
    }),
  ).toBeVisible();
  expect(screen.getByRole('link', { name: 'Quiet' })).toBeVisible();
  expect(
    screen.getByRole('status', { name: 'Entity results' }),
  ).toHaveTextContent('8 entities · 6 funding sources · 1 person');
});

test('the currency changes sizes and never positions, and an entity without it is a ring', async () => {
  const { container, go } = open();
  await picture();
  const drawn = (id: string) => {
    const node = container.querySelector(`[data-node="${id}"]`)!;
    return {
      place: node.getAttribute('transform'),
      radius: node.querySelector('circle')?.getAttribute('r'),
      ring: node.querySelector('[data-ring]') !== null,
    };
  };
  const before = drawn('entity:acme');
  expect(before).toMatchObject({ radius: '20', ring: false });
  fireEvent.click(screen.getByRole('button', { name: 'USDM' }));
  expect(lastPush()).toContain('view=network&currency=USDM');
  go('view=network&currency=USDM');
  expect(drawn('entity:acme')).toEqual({
    place: before.place,
    radius: '4',
    ring: true,
  });
  expect(drawn('entity:sundae')).toMatchObject({ radius: '10', ring: false });
  expect(screen.getByText('No USDM amount on record')).toBeVisible();
  // Every entity is still counted: a currency is not a filter.
  expect(
    screen.getByRole('status', { name: 'Entity results' }),
  ).toHaveTextContent('8 entities ·');
  expect(screen.queryByRole('button', { name: 'Reset filters' })).toBeNull();
});

test('the keyboard and the buttons zoom, pan and return to the start', async () => {
  const { container } = open();
  const stop = await picture();
  const layer = container.querySelector('svg[viewBox] > g[data-layer]')!;
  const press = (key: string) => fireEvent.keyDown(stop, { key });
  expect(stop).toHaveAttribute('tabindex', '0');
  expect(stop.querySelectorAll('a, button, [tabindex]')).toHaveLength(0);
  press('+');
  expect(layer.getAttribute('transform')).toContain('scale(1.5)');
  const zoomed = layer.getAttribute('transform');
  press('ArrowRight');
  expect(layer.getAttribute('transform')).not.toBe(zoomed);
  press('0');
  expect(layer).toHaveAttribute('transform', 'translate(0,0) scale(1)');
  fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
  fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
  fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
  expect(layer.getAttribute('transform')).toContain('scale(1.5)');
  fireEvent.click(screen.getByRole('button', { name: 'Return to the start' }));
  expect(layer).toHaveAttribute('transform', 'translate(0,0) scale(1)');
  // Ctrl and plus is the browser's own zoom.
  expect(fireEvent.keyDown(stop, { key: '+', ctrlKey: true })).toBe(true);
  expect(layer).toHaveAttribute('transform', 'translate(0,0) scale(1)');
});

test('a zoom takes a moment, or none when the reader chose less motion here', async () => {
  deviceAsks = false;
  const { container } = open();
  await picture();
  const layer = container.querySelector('[data-layer]')!;
  const frames: FrameRequestCallback[] = [];
  const request = vi
    .spyOn(window, 'requestAnimationFrame')
    .mockImplementation((frame) => frames.push(frame));
  const began = performance.now();
  fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
  expect(layer.getAttribute('transform')).toContain('scale(1)');
  frames.shift()!(began);
  expect(frames).toHaveLength(1);
  frames.shift()!(began + 60_000);
  expect(layer.getAttribute('transform')).toContain('scale(1.5)');
  expect(frames).toEqual([]);
  request.mockRestore();
  document.documentElement.dataset.motion = 'reduce';
  fireEvent.click(screen.getByRole('button', { name: 'Return to the start' }));
  expect(layer).toHaveAttribute('transform', 'translate(0,0) scale(1)');
});

test('a dragged node stays where it is put until the start button is pressed', async () => {
  const { container } = open();
  const svg = (await picture()).querySelector('svg')!;
  const place = () =>
    container
      .querySelector('[data-node="funder:amaru"]')!
      .getAttribute('transform');
  const start = place();
  const [x, y] = start!.match(/[\d.]+/g)!.map(Number);
  const at = (dx: number) => ({ clientX: x + dx, clientY: y });
  fireEvent.pointerDown(svg, at(funderRadius + 5));
  fireEvent.pointerMove(window, at(funderRadius + 105));
  fireEvent.pointerUp(window, at(funderRadius + 105));
  fireEvent.pointerMove(window, at(900));
  expect(place()).toBe(`translate(${x + 100} ${y})`);
  fireEvent.click(screen.getByRole('button', { name: 'Return to the start' }));
  expect(place()).toBe(start);
});

test('a wheel or one finger scrolls the page, and Ctrl with a wheel or two fingers move the picture', async () => {
  const { container } = open();
  const svg = (await picture()).querySelector('svg')!;
  const layer = container.querySelector('[data-layer]')!;
  expect(fireEvent.wheel(svg, { deltaY: -100 })).toBe(true);
  const finger = (clientX: number) => ({ clientX, clientY: 300 });
  fireEvent.touchStart(svg, { touches: [finger(300)] });
  expect(fireEvent.touchMove(svg, { touches: [finger(200)] })).toBe(true);
  expect(layer.getAttribute('transform')).toBeNull();

  expect(fireEvent.wheel(svg, { deltaY: -100, ctrlKey: true })).toBe(false);
  expect(layer.getAttribute('transform')).toMatch(/scale\(1\.4/);
  fireEvent.click(screen.getByRole('button', { name: 'Return to the start' }));
  fireEvent.touchStart(svg, { touches: [finger(500), finger(600)] });
  expect(
    fireEvent.touchMove(svg, { touches: [finger(450), finger(650)] }),
  ).toBe(false);
  expect(layer).toHaveAttribute('transform', 'translate(-550,-300) scale(2)');
});

test('a phone opens the list, and the picture is one press away', async () => {
  screenSize.isMobile = true;
  const { container } = open();
  await waitFor(() =>
    expect(container.querySelector('[data-network-list]')).not.toBeNull(),
  );
  expect(screen.queryByRole('application')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Picture' }));
  expect(lastPush()).toContain('view=network&show=picture');
});

test('the search and filters stay when the view changes', async () => {
  const { go } = open('view=network&q=sundae&kind=company');
  await picture();
  expect(
    screen.getByRole('status', { name: 'Entity results' }),
  ).toHaveTextContent('1 of 8 entities');
  fireEvent.click(
    within(screen.getByRole('group', { name: 'View' })).getByRole('button', {
      name: 'Cards',
    }),
  );
  expect(lastPush()).toBe(
    '/en/cardano-treasury-funded-entities?q=sundae&kind=company',
  );
  go('view=network&kind=person');
  expect(
    screen.getByRole('heading', { name: 'No entities match' }),
  ).toBeVisible();
});

test('a request that fails shows the existing error, and a retry reads it again', async () => {
  open();
  fetcher.mockResolvedValueOnce(new Response('', { status: 503 }));
  expect(
    await screen.findByRole('heading', {
      name: 'We could not load the entities',
    }),
  ).toBeVisible();
  // A reader can still leave for another view.
  expect(screen.getByRole('button', { name: 'Table' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await picture();
  expect(fetcher).toHaveBeenCalledTimes(2);
});

test('a source that could not be read is named, and the entities that depend on it are counted', async () => {
  const view = networkFixture();
  view.sources = view.sources.map((row) =>
    row.source === 'project-catalyst'
      ? { ...row, availability: 'unavailable', readAt: null }
      : row,
  );
  view.nodes.push(entity('lost', {}, { unavailable: ['project-catalyst'] }));
  const { container } = open('view=network', view);
  await picture();
  expect(screen.getByText('Project Catalyst could not be read')).toBeVisible();
  expect(
    screen.getByText(/1 entity that has no other link is not drawn/),
  ).toBeVisible();
  expect(nodeIds(container)).not.toContain('entity:lost');
  expect(nodeIds(container)).toContain('funder:project-catalyst');
});

test('a saved copy of Catalyst is dated', async () => {
  open();
  await picture();
  expect(
    screen.getByText(/Project Catalyst awards are from our saved copy/),
  ).toHaveTextContent('31 December 2026');
});
