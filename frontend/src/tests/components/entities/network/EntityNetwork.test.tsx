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
const screenSize = vi.hoisted(() => ({
  isMobile: false,
  isDesktop: true,
}));
vi.mock('@/hooks/useScreenDimension', () => ({
  useScreenDimension: () => screenSize,
}));

let deviceAsks = true;
const fetcher = vi.fn<(url: string) => Promise<Response>>();
beforeEach(() => {
  nav.current = 'view=network';
  Object.assign(screenSize, { isMobile: false, isDesktop: true });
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
  fetcher.mockImplementation(async (url) =>
    Response.json(
      url.endsWith('/awards')
        ? { kind: 'awards', awards: [], sources: [] }
        : view,
    ),
  );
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
  expect(screen.getByRole('button', { name: 'Quiet' })).toBeVisible();
  expect(
    screen.getByRole('status', { name: 'Entity results' }),
  ).toHaveTextContent(
    '11 nodes showing: 8 entities · 6 funding sources (4 are entities too) · 1 person',
  );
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
  ).toHaveTextContent('11 nodes showing');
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
  const { go } = open(
    'view=network&q=sundae&kind=company&source=cardano-treasury',
  );
  await picture();
  expect(
    screen.getByRole('status', { name: 'Entity results' }),
  ).toHaveTextContent('5 of 11 nodes showing');
  fireEvent.click(
    within(screen.getByRole('group', { name: 'View' })).getByRole('button', {
      name: 'Cards',
    }),
  );
  expect(lastPush()).toBe(
    '/en/cardano-treasury-funded-entities?q=sundae&kind=company',
  );
  go('view=network&kind=person&people=off');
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

const choose = (select: string, option: string) => {
  fireEvent.click(screen.getByRole('combobox', { name: select }));
  fireEvent.click(screen.getByRole('option', { name: option }));
};
const details = () => screen.queryByRole('dialog');

test('each filter writes its setting, and the picture and count follow the address', async () => {
  const { container, go } = open();
  await picture();
  choose('Funding source', 'Cardano treasury');
  expect(lastPush()).toMatch(/\?view=network&source=cardano-treasury$/);
  choose('Kind of link', 'Related entities');
  expect(lastPush()).toMatch(/&link=related$/);
  choose('Year', 'Up to 2025');
  expect(lastPush()).toMatch(/&until=2025$/);
  fireEvent.click(screen.getByRole('switch', { name: 'Show people' }));
  expect(lastPush()).toMatch(/&people=off&until=2025$/);

  go('view=network&source=cardano-treasury&people=off');
  await picture();
  expect(nodeIds(container).toSorted()).toEqual([
    'entity:acme',
    'entity:sundae',
    'funder:cardano-treasury',
    'funder:intersect-grants',
  ]);
  expect(
    screen.getByRole('status', { name: 'Entity results' }),
  ).toHaveTextContent('4 of 11 nodes showing');
  expect(screen.getByRole('switch', { name: 'Show people' })).not.toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
  expect(nav.router.replace.mock.lastCall?.[0]).toMatch(/\?view=network$/);
});

test('undated awards are counted beside the year, and a reader leaves them out', async () => {
  const { go } = open('view=network&until=2026');
  await picture();
  const undated = () =>
    screen.getByRole('switch', { name: /awards? without a date/ });
  expect(undated()).toHaveAccessibleName('Include 4 awards without a date');
  expect(undated()).toBeChecked();
  expect(
    screen.getByText(/^Sizes and totals are those of all years/),
  ).toBeVisible();
  fireEvent.click(undated());
  expect(lastPush()).toMatch(/&until=2026&undated=off$/);
  go('view=network&source=amaru&undated=off');
  expect(undated()).toHaveAccessibleName('Include 1 award without a date');
  expect(undated()).not.toBeChecked();
});

test('a search keeps the picture whole, moves it to the best match and opens its details', async () => {
  const { container, go } = open();
  await picture();
  const layer = container.querySelector('[data-layer]')!;
  go('view=network&q=sund');
  expect(nodeIds(container)).toHaveLength(10);
  expect(layer.getAttribute('transform')).toContain('scale(2)');
  const found = within(screen.getByRole('group', { name: '1 match' }));
  fireEvent.click(found.getByRole('button', { name: 'Sundae' }));
  expect(lastPush()).toMatch(/&q=sund&node=entity%3Asundae$/);
});

test('a press on a node selects the nearest one, and a drag or an empty press selects none', async () => {
  const { container, go } = open();
  const svg = (await picture()).querySelector('svg')!;
  const [x, y] = container
    .querySelector('[data-node="funder:amaru"]')!
    .getAttribute('transform')!
    .match(/[\d.]+/g)!
    .map(Number);
  const at = (dx: number) => ({ clientX: x + dx, clientY: y });
  fireEvent.pointerDown(svg, at(0));
  fireEvent.pointerMove(window, at(40));
  fireEvent.pointerUp(window, at(40));
  fireEvent.click(svg, at(40));
  fireEvent.pointerDown(svg, { clientX: 1, clientY: 1 });
  fireEvent.click(svg, { clientX: 1, clientY: 1 });
  expect(nav.router.push).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Return to the start' }));
  fireEvent.pointerDown(svg, at(funderRadius + 5));
  fireEvent.click(svg, at(funderRadius + 5));
  expect(lastPush()).toMatch(/&node=funder%3Aamaru$/);

  go('view=network&node=entity:acme');
  const faded = [
    ...container.querySelectorAll<SVGElement>('[data-node][data-faded]'),
  ].map(({ dataset }) => dataset.node);
  expect(faded).toContain('entity:sundae');
  for (const near of [
    'entity:acme',
    'funder:cardano-treasury',
    'entity:beacon',
    'person:ada-sample',
  ])
    expect(faded).not.toContain(near);
  expect(container.querySelectorAll('[data-selected]')).toHaveLength(1);
});

test('a shared address opens the same node without taking the focus, also when a filter hides it', async () => {
  open('view=network&node=entity:beacon&source=cardano-treasury&until=2026');
  const panel = await screen.findByRole('dialog', { name: 'Beacon' });
  expect(panel).not.toContainElement(document.activeElement as HTMLElement);
  expect(
    screen.getByRole('status', { name: 'Entity results' }),
  ).toHaveTextContent('5 of 11 nodes showing');
});

test('details opened from the list take the focus, and Escape gives it back', async () => {
  const { go } = open('view=network&show=list');
  const name = (await screen.findAllByRole('button', { name: 'Sundae' }))[0];
  name.focus();
  fireEvent.click(name);
  expect(lastPush()).toMatch(/&show=list&node=entity%3Asundae$/);
  go('view=network&show=list&node=entity:sundae');
  const panel = await screen.findByRole('dialog', { name: 'Sundae' });
  await waitFor(() =>
    expect(panel).toContainElement(document.activeElement as HTMLElement),
  );
  // Another node from inside the panel keeps the focus there.
  const inside = within(panel).getAllByRole('button', {
    name: 'Cardano treasury',
  })[0];
  inside.focus();
  fireEvent.click(inside);
  go('view=network&show=list&node=funder:cardano-treasury');
  const next = await screen.findByRole('dialog', { name: 'Cardano treasury' });
  await waitFor(() =>
    expect(next).toContainElement(document.activeElement as HTMLElement),
  );
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(lastPush()).toMatch(/&show=list$/);
  go('view=network&show=list');
  await waitFor(() => expect(details()).toBeNull());
  expect(name).toHaveFocus();
});

test('a name of the node that an address opened moves the focus into its details', async () => {
  open('view=network&show=list&node=entity:sundae');
  const panel = await screen.findByRole('dialog', { name: 'Sundae' });
  const [name] = screen.getAllByRole('button', { name: 'Sundae' });
  name.focus();
  fireEvent.click(name);
  await waitFor(() =>
    expect(panel).toContainElement(document.activeElement as HTMLElement),
  );
});

test('the focus goes back to the last name pressed outside the open details', async () => {
  const { go } = open('view=network&show=list');
  const press = async (name: HTMLElement, id: string, title: string) => {
    name.focus();
    fireEvent.click(name);
    go(`view=network&show=list&node=${id}`);
    const panel = await screen.findByRole('dialog', { name: title });
    await waitFor(() =>
      expect(panel).toContainElement(document.activeElement as HTMLElement),
    );
    return within(panel);
  };
  const [acme] = await screen.findAllByRole('button', { name: 'Acme' });
  const [sundae] = screen.getAllByRole('button', { name: 'Sundae' });
  await press(acme, 'entity:acme', 'Acme');
  const panel = await press(sundae, 'entity:sundae', 'Sundae');
  await press(
    panel.getAllByRole('button', { name: 'Cardano treasury' })[0],
    'funder:cardano-treasury',
    'Cardano treasury',
  );
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  go('view=network&show=list');
  await waitFor(() => expect(details()).toBeNull());
  expect(sundae).toHaveFocus();
});

test('below the desktop width the details are a sheet', async () => {
  screenSize.isDesktop = false;
  open('view=network&node=entity:acme');
  const sheet = await screen.findByRole('dialog', { name: 'Acme' });
  expect(sheet).toHaveAttribute('data-side', 'bottom');
  fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
  expect(lastPush()).toMatch(/\?view=network$/);
});

test('a node that is not in the network is dropped with the existing notice', async () => {
  const { container } = open('view=network&node=entity:gone');
  await picture();
  expect(details()).toBeNull();
  expect(screen.getByText(/\bnode\b/)).toBeVisible();
  expect(container.querySelector('[data-faded]')).toBeNull();
  expect(nav.router.replace.mock.lastCall?.[0]).toMatch(/\?view=network$/);
});

test('closing details that an address opened leaves the focus in the network', async () => {
  const { go } = open('view=network&show=list&node=entity:sundae');
  const panel = await screen.findByRole('dialog', { name: 'Sundae' });
  const close = within(panel).getByRole('button', { name: 'Close' });
  close.focus();
  fireEvent.click(close);
  go('view=network&show=list');
  await waitFor(() => expect(details()).toBeNull());
  expect(document.querySelector('[data-entity-network]')).toContainElement(
    document.activeElement as HTMLElement,
  );
});
