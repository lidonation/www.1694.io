import { handles } from '../utils/visibleHandleMock';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { beforeEach, expect, test, vi } from 'vitest';
import { useContext } from 'react';
import {
  ProfileFrame,
  ProfileOverviewContext,
} from '@/components/dreps/profile/ProfileFrame';
import { ProfileTabSection } from '@/components/dreps/profile/ProfileTabSection';
import { expectNoAxeViolations } from '../components/ui/helpers';
import en from '../../../messages/en.json';
import de from '../../../messages/de.json';
import type { SingleDRep } from '../../../types/api';

const idA = 'drep1y2200we9c904un36tzaearntzzl63snffuul9qsk0te4utqfkke0w';
const idB = 'drep1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqua9udh';
const tabs = ['Profile', 'Timeline', 'Votes', 'Delegators', 'Notes'];

const m = vi.hoisted(() => ({
  pathname: '',
  push: vi.fn(),
  request: vi.fn(),
}));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => m.pathname,
  useParams: () => ({ locale: 'en', drepid: m.pathname.split('/')[3] }),
  useRouter: () => ({ push: m.push, replace: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock('@/services/requests/getSingleDrepViaVoterId', () => ({
  getSingleDRepViaVoterId: m.request,
}));

vi.mock('@/components/atoms/DynamicDRepProfileCard', () => ({
  default: ({
    frame,
    content,
  }: {
    frame: {
      heading: React.ReactNode;
      navigation: React.ReactNode;
      sectionTitle: string;
      band?: React.ReactNode;
    };
    content?: React.ReactNode;
  }) => (
    <div data-shared-profile-chrome="">
      {frame.heading}
      {frame.band !== undefined && <div data-profile-band="">{frame.band}</div>}
      {frame.navigation}
      <ProfileTabSection title={frame.sectionTitle}>
        {content}
      </ProfileTabSection>
    </div>
  ),
}));

const record = (id: string, name: string | null = 'Ada Lovelace') =>
  ({ view: id, drep_id: 42, drep_name: name }) as SingleDRep;

function TabContent() {
  const overview = useContext(ProfileOverviewContext);
  const content = <p>Tab content</p>;
  if (!overview) return content;
  return (
    <>
      {overview.frame.heading}
      {overview.frame.navigation}
      <ProfileTabSection title={overview.frame.sectionTitle}>
        {content}
      </ProfileTabSection>
    </>
  );
}

function view({
  id = idA,
  tab = '',
  drep = record(id) as SingleDRep | null,
  locale = 'en' as 'en' | 'de',
} = {}) {
  m.pathname = `/${locale}/dreps/${id}${tab && `/${tab}`}`;
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale={locale}
        messages={locale === 'en' ? en : de}
      >
        <ProfileFrame drepId={id} initialDRep={drep}>
          <TabContent />
        </ProfileFrame>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const nav = () => screen.getByRole('navigation', { name: 'Profile sections' });
const links = () => within(nav()).getAllByRole('link');
const settle = () =>
  act(() => new Promise((resolve) => setTimeout(resolve, 30)));

async function key(name: string) {
  act(() => {
    fireEvent.keyDown(document.activeElement as Element, { key: name });
  });
  await settle();
}

async function openSections() {
  const trigger = within(nav()).getByRole('button', { name: /^Section: / });
  act(() => trigger.focus());
  await key('ArrowDown');
  return screen.getAllByRole('menuitemradio');
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  m.request.mockImplementation(async () => record(idA));
});

test('the navigation is five links in order, in the reader’s locale, with the current one marked', async () => {
  const { container } = view({ tab: 'votes' });
  expect(links().map((link) => link.textContent)).toEqual(tabs);
  expect(links().map((link) => link.getAttribute('href'))).toEqual([
    `/en/dreps/${idA}`,
    `/en/dreps/${idA}/timeline`,
    `/en/dreps/${idA}/votes`,
    `/en/dreps/${idA}/delegators`,
    `/en/dreps/${idA}/notes`,
  ]);
  expect(
    links().filter((link) => link.getAttribute('aria-current') === 'page'),
  ).toEqual([screen.getByRole('link', { name: 'Votes' })]);
  expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  await expectNoAxeViolations(container);
});

test('a German reader gets German labels and German addresses', () => {
  view({ locale: 'de', tab: 'delegators' });
  const german = screen.getByRole('navigation', { name: 'Profilbereiche' });
  expect(
    within(german)
      .getAllByRole('link')
      .map((link) => [link.textContent, link.getAttribute('href')]),
  ).toEqual([
    ['Profil', `/de/dreps/${idA}`],
    ['Zeitleiste', `/de/dreps/${idA}/timeline`],
    ['Abstimmungen', `/de/dreps/${idA}/votes`],
    ['Delegierende', `/de/dreps/${idA}/delegators`],
    ['Notizen', `/de/dreps/${idA}/notes`],
  ]);
  expect(
    within(german).getByRole('link', { name: 'Delegierende' }),
  ).toHaveAttribute('aria-current', 'page');
});

test('a remembered tab is ignored: the profile address shows Profile and nothing writes the key', () => {
  const key = `DREP_LAST_TAB_${idA}`;
  localStorage.setItem(key, 'votes');
  const write = vi.spyOn(Storage.prototype, 'setItem');
  view();
  expect(screen.getByRole('link', { name: 'Profile' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(screen.getByRole('link', { name: 'Votes' })).not.toHaveAttribute(
    'aria-current',
  );
  fireEvent.click(screen.getByRole('link', { name: 'Timeline' }));
  expect(
    write.mock.calls.filter(([name]) => name.includes('LAST_TAB')),
  ).toEqual([]);
  expect(m.push).not.toHaveBeenCalled();
  write.mockRestore();
});

test('the Notes link belongs to the profile being read, never the global feed', () => {
  const first = view({ id: idA });
  expect(screen.getByRole('link', { name: 'Notes' })).toHaveAttribute(
    'href',
    `/en/dreps/${idA}/notes`,
  );
  first.unmount();
  view({ id: idB });
  expect(screen.getByRole('link', { name: 'Notes' })).toHaveAttribute(
    'href',
    `/en/dreps/${idB}/notes`,
  );
  expect(document.querySelector('a[href$="/dreps/notes"]')).toBeNull();
  expect(nav()).not.toHaveTextContent(/\d/);
});

test.each(['', 'timeline', 'votes', 'delegators', 'notes'])(
  'route "%s" has one h1 with the DRep’s name and one undrawn h2 with the tab’s name',
  (tab) => {
    view({ tab });
    const h1 = screen.getAllByRole('heading', { level: 1 });
    expect(h1.map((heading) => heading.textContent)).toEqual(['Ada Lovelace']);
    const h2 = screen.getAllByRole('heading', { level: 2 });
    expect(h2.map((heading) => heading.textContent)).toEqual([
      tabs[['', 'timeline', 'votes', 'delegators', 'notes'].indexOf(tab)],
    ]);
    expect(h2[0]).toHaveClass('sr-only');
    expect(h2[0]).not.toHaveAttribute('aria-hidden');
    expect(
      screen.getByRole('region', { name: h2[0].textContent! }),
    ).toContainElement(screen.getByText('Tab content'));
  },
);

test('a DRep with no name has the missing-name label as the h1', () => {
  view({ drep: record(idA, null) });
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'No name provided',
  );
});

test('an unverified name heads the profile with its flag, and an authored name wins', () => {
  const { unmount } = view({
    drep: { ...record(idA, null), unverified_name: 'Everstake' },
  });
  const heading = screen.getByRole('heading', { level: 1 });
  expect(heading).toHaveTextContent('Everstake');
  expect(within(heading).getByText('Unverified')).toBeInTheDocument();
  expect(
    within(screen.getByRole('navigation', { name: 'Breadcrumb' })).getByText(
      'Everstake',
    ),
  ).toBeInTheDocument();
  unmount();
  view({ drep: { ...record(idA), unverified_name: 'Everstake' } });
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'Ada Lovelace',
  );
  expect(screen.queryByText('Unverified')).not.toBeInTheDocument();
});

test('the breadcrumb is Home / DReps / name, and Back to DReps goes to the plain directory when opened directly', () => {
  view();
  const trail = within(screen.getByRole('navigation', { name: 'Breadcrumb' }));
  expect(trail.getByRole('link', { name: 'Home' })).toHaveAttribute(
    'href',
    '/en',
  );
  expect(trail.getByRole('link', { name: 'DReps' })).toHaveAttribute(
    'href',
    '/en/dreps/list',
  );
  expect(trail.getByText('Ada Lovelace')).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(screen.getByRole('link', { name: 'Back to DReps' })).toHaveAttribute(
    'href',
    '/en/dreps/list',
  );
});

const leftList = (drepId: string) =>
  sessionStorage.setItem(
    '1694.directoryReturn',
    JSON.stringify({
      search: '?s=ada&on_chain=inactive&sort=votes&order=asc&page=2',
      drepId,
      scrollY: 300,
    }),
  );

test('Back to DReps and the breadcrumb return to the list address this tab left', () => {
  leftList(idA);
  view({ locale: 'de' });
  const address =
    '/de/dreps/list?s=ada&on_chain=inactive&sort=votes&order=asc&page=2';
  expect(
    screen.getByRole('link', { name: 'Zurück zu den DReps' }),
  ).toHaveAttribute('href', address);
  expect(screen.getByRole('link', { name: 'DReps' })).toHaveAttribute(
    'href',
    address,
  );
});

test('following Back to DReps or the breadcrumb in this tab restores the list position; a new-tab click does not (#298)', () => {
  const pending = () =>
    JSON.parse(sessionStorage.getItem('1694.directoryReturn')!).pending;
  leftList(idA);
  view();
  const back = screen.getByRole('link', { name: 'Back to DReps' });
  fireEvent.click(back, { metaKey: true });
  expect(pending()).toBeUndefined();
  fireEvent.click(back);
  expect(pending()).toBe(true);

  leftList(idA);
  fireEvent.click(screen.getByRole('link', { name: 'DReps' }));
  expect(pending()).toBe(true);
});

test('a list left for a different DRep links this profile to the plain list (#298)', () => {
  leftList(idB);
  view();
  expect(screen.getByRole('link', { name: 'Back to DReps' })).toHaveAttribute(
    'href',
    '/en/dreps/list',
  );
  fireEvent.click(screen.getByRole('link', { name: 'Back to DReps' }));
  expect(sessionStorage.getItem('1694.directoryReturn')).not.toContain(
    'pending',
  );
});

test('a stored address that is not the directory is not followed', () => {
  sessionStorage.setItem('1694.directoryReturn', 'https://evil.example/');
  view();
  expect(screen.getByRole('link', { name: 'Back to DReps' })).toHaveAttribute(
    'href',
    '/en/dreps/list',
  );
});

test('below 768 px every destination is reachable from the section selector by keyboard', async () => {
  view({ tab: 'timeline' });
  const rows = await openSections();
  expect(rows.map((row) => row.textContent)).toEqual(tabs);
  expect(screen.getByRole('menuitemradio', { name: 'Timeline' })).toBeChecked();
  for (const [index, label] of tabs.entries()) {
    await key(index === 0 ? 'Home' : 'ArrowDown');
    expect(screen.getByRole('menuitemradio', { name: label })).toHaveFocus();
  }
  await key('Enter');
  expect(m.push).toHaveBeenCalledTimes(1);
  expect(m.push.mock.calls[0][0]).toBe(`/en/dreps/${idA}/notes`);
});

test('an automatic option has three links and the same three selector entries', async () => {
  for (const [id, name] of [
    ['drep_always_abstain', 'Always Abstain'],
    ['drep_always_no_confidence', 'Always No Confidence'],
  ]) {
    const { unmount } = view({
      id,
      drep: { view: id, type: 'voting_option' } as SingleDRep,
    });
    expect(links().map((link) => link.textContent)).toEqual([
      'Profile',
      'Timeline',
      'Delegators',
    ]);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(name);
    expect((await openSections()).map((row) => row.textContent)).toEqual([
      'Profile',
      'Timeline',
      'Delegators',
    ]);
    unmount();
  }
});

test('a record the server resolved is shown at once, without a loading state', () => {
  m.request.mockReturnValue(new Promise(() => {}));
  view();
  expect(screen.getByText('Tab content')).toBeVisible();
  expect(document.querySelector('[data-route-skeleton="profile"]')).toBeNull();
});

test('when the server could not resolve the record the browser asks, and a 404 shows the unknown-DRep page', async () => {
  m.request.mockRejectedValue({ response: { status: 404 } });
  view({ drep: null });
  expect(
    document.querySelector('[data-route-skeleton="profile"]'),
  ).not.toBeNull();
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  await settle();
  expect(
    screen.getByRole('heading', { level: 1, name: 'No DRep with this ID' }),
  ).toBeVisible();
  expect(screen.queryByRole('navigation', { name: 'Profile sections' })).toBe(
    null,
  );
  expect(screen.queryByText('Tab content')).not.toBeInTheDocument();
});

test.each([
  ['a 500', { response: { status: 500 } }],
  ['a network error', new Error('Network Error')],
])(
  '%s is not "unknown": could not load with Try again, inside the frame with the navigation',
  async (_, failure) => {
    m.request.mockRejectedValue(failure);
    view({ drep: null, tab: 'votes' });
    await settle();
    const panel = document.querySelector('[data-system-page="error"]')!;
    expect(panel).toHaveTextContent('We could not load this profile');
    expect(panel).toHaveTextContent(
      'Your wallet and settings are not affected.',
    );
    expect(screen.queryByText('No DRep with this ID')).not.toBeInTheDocument();
    expect(screen.queryByText('Tab content')).not.toBeInTheDocument();
    expect(links().map((link) => link.textContent)).toEqual(tabs);
    expect(screen.getByRole('link', { name: 'Votes' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Back to DReps' })).toBeVisible();

    m.request.mockResolvedValue(record(idA));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await settle();
    expect(screen.getByText('Tab content')).toBeVisible();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Ada Lovelace',
    );
    expect(m.request).toHaveBeenCalledTimes(2);
  },
);

test('authored headings and breadcrumb names carry the declared source language, not German', () => {
  view({
    locale: 'de',
    drep: {
      ...record(idA),
      metadata: {
        json_metadata: {
          body: { givenName: { '@value': '山田 Amina', '@language': 'ja' } },
        },
      },
    },
  });
  expect(
    screen.getByRole('heading', { level: 1, name: '山田 Amina' }),
  ).toHaveAttribute('lang', 'ja');
  for (const name of screen.getAllByText('山田 Amina'))
    expect(name).toHaveAttribute('translate', 'no');
});

test('automatic headings use translated option labels and inherit the interface language', () => {
  view({
    locale: 'de',
    id: 'drep_always_abstain',
    drep: { view: 'drep_always_abstain', type: 'voting_option' } as SingleDRep,
  });
  const title = screen.getByRole('heading', {
    level: 1,
    name: de.directory.list.abstain,
  });
  expect(title).not.toHaveAttribute('lang', '');
  expect(title).not.toHaveAttribute('translate', 'no');
});

test.each(['timeline', 'votes', 'delegators', 'notes'])(
  'keeps the identity-and-figures presentation around %s instead of replacing it with a heading',
  (tab) => {
    const { container } = view({ tab });
    expect(
      container.querySelector('[data-shared-profile-chrome]'),
    ).toContainElement(screen.getByText('Tab content'));
  },
);

test('the Notes owner band stays above the tab navigation (spec 08)', () => {
  view({ tab: 'notes' });
  const band = document.querySelector('[data-profile-band]');
  expect(band).not.toBeNull();
  expect(
    band!.compareDocumentPosition(nav()) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});

test.each(['timeline', 'votes', 'delegators'])(
  'the %s tab has no owner band slot',
  (tab) => {
    view({ tab });
    expect(document.querySelector('[data-profile-band]')).toBeNull();
  },
);

test('profile heading shows a chip beside the name without changing the breadcrumb', () => {
  handles.lookup.mockImplementation((id) =>
    id === idA ? 'ada@drep' : undefined,
  );
  view();
  const title = screen.getByRole('heading', { level: 1 });
  expect(within(title).getByText('Ada Lovelace')).toBeVisible();
  expect(within(title).getByTitle('$ada@drep')).toBeVisible();
  expect(screen.getAllByTitle('$ada@drep')).toHaveLength(1);
});

test('profile heading uses the handle instead of a missing name', () => {
  handles.lookup.mockImplementation((id) =>
    id === idA ? 'ada@drep' : undefined,
  );
  view({ drep: record(idA, null) });
  expect(
    screen.getByRole('heading', { level: 1, name: 'ADA Handle $ada@drep' }),
  ).toBeVisible();
});

test('the breadcrumb uses the handle instead of a missing name, as plain text (#752)', () => {
  handles.lookup.mockImplementation((id) =>
    id === idA ? 'ada@drep' : undefined,
  );
  view({ drep: record(idA, null) });
  const trail = screen.getByRole('navigation', { name: 'Breadcrumb' });
  expect(trail).toHaveTextContent('$ada@drep');
  expect(trail).not.toHaveTextContent('No name provided');
  expect(within(trail).queryByTitle('$ada@drep')).toBeNull();
  expect(within(trail).getByText('$ada@drep')).toHaveAttribute(
    'translate',
    'no',
  );
});

test('the breadcrumb keeps the published name when a handle also resolves', () => {
  handles.lookup.mockImplementation((id) =>
    id === idA ? 'ada@drep' : undefined,
  );
  view();
  const trail = screen.getByRole('navigation', { name: 'Breadcrumb' });
  expect(trail).toHaveTextContent('Ada Lovelace');
  expect(trail).not.toHaveTextContent('$ada@drep');
});

test('without a usable handle the breadcrumb keeps the missing-name fallback', () => {
  handles.lookup.mockImplementation(() => 'not a handle!');
  view({ drep: record(idA, null) });
  expect(
    screen.getByRole('navigation', { name: 'Breadcrumb' }),
  ).toHaveTextContent('No name provided');
});
