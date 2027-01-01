import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { NetworkDetails } from '@/components/entities/network/NetworkDetails';
import type { NetworkView } from '@/lib/entityNetwork';
import { entityPath } from '@/lib/entityRoutes';
import en from '../../../../../messages/en.json';
import {
  entity,
  networkFixture,
  received,
} from '../../../lib/entityNetworkFixture';

const award = (id: string, value: string, date: string | null) => ({
  source: 'cardano-treasury',
  id,
  round: null,
  title: `Award ${id}`,
  record: { kind: 'governance-action', id },
  status: 'enacted',
  date,
  amount: {
    availability: 'published',
    meaning: 'withdrawn',
    currency: 'ADA',
    value,
  },
  shared: false,
});
const awards = (...list: ReturnType<typeof award>[]) => ({
  kind: 'awards',
  awards: list,
  sources: [],
});

const fetcher = vi.fn<(url: string) => Promise<Response>>();
beforeEach(() => {
  fetcher.mockReset();
  fetcher.mockImplementation(async () => Response.json(awards()));
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => vi.unstubAllGlobals());

const onOpen = vi.fn();
function open(id: string, view: NetworkView = networkFixture()) {
  onOpen.mockReset();
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <NetworkDetails
          view={view}
          node={view.nodes.find((node) => node.id === id)!}
          onOpen={onOpen}
        />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
const section = (name: string) =>
  within(screen.getByRole('heading', { name }).closest('section')!);

test('an entity shows its kind, each source, its people and links with their evidence, and its single awards', async () => {
  fetcher.mockImplementation(async () =>
    Response.json(awards(award('one', '12000000', '2026-01-02'))),
  );
  open('entity:acme');
  expect(screen.getByText('Company')).toBeVisible();
  expect(screen.getByRole('link', { name: 'View profile' })).toHaveAttribute(
    'href',
    expect.stringContaining(entityPath('acme')),
  );

  const sources = section('Awards by source');
  fireEvent.click(sources.getByRole('button', { name: 'Cardano treasury' }));
  expect(onOpen).toHaveBeenCalledWith('funder:cardano-treasury');
  expect(sources.getByText(/2 January 2026 to 4 March 2026/)).toBeVisible();

  const related = section('Related entities');
  expect(related.getByRole('listitem')).toHaveTextContent(
    'Acme is an investor in Beacon',
  );
  expect(
    related.getByRole('link', { name: /Source: example.org/ }),
  ).toHaveAttribute('href', 'https://example.org/investor');
  fireEvent.click(related.getByRole('button', { name: 'Beacon' }));
  expect(onOpen).toHaveBeenCalledWith('entity:beacon');

  const people = section('People');
  expect(people.getByRole('listitem')).toHaveTextContent('Ada Sample');
  expect(
    people.getByRole('link', { name: /Source: example.org/ }),
  ).toHaveAttribute('href', 'https://example.org/founder');

  expect(await screen.findByText('Award one')).toBeVisible();
  expect(fetcher).toHaveBeenCalledOnce();
  expect(fetcher.mock.lastCall?.[0]).toMatch(/\/entities\/acme\/awards$/);
});

test('ada and USDM each have their own line, and no sum', () => {
  open('entity:sundae');
  const totals = document.querySelector('[data-awarded-totals]')!;
  expect(
    [...totals.querySelectorAll('li')].map((line) => line.textContent),
  ).toEqual([
    expect.stringMatching(/^₳.*70/),
    expect.stringMatching(/791.*USDM$/),
  ]);
});

test('an entity with no links says so, never an amount, and asks for no awards', () => {
  open('entity:quiet');
  expect(screen.getByText('No award on record')).toBeVisible();
  expect(document.body).not.toHaveTextContent('₳');
  expect(screen.queryByRole('heading', { name: 'People' })).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
});

test('an entity whose source could not be read is not said to have no award', () => {
  const view = networkFixture();
  view.nodes.push(entity('lost', {}, { unavailable: ['project-catalyst'] }));
  open('entity:lost', view);
  expect(
    screen.getByText('Project Catalyst could not be read just now.'),
  ).toBeVisible();
  expect(screen.queryByText('No award on record')).toBeNull();
});

test('undated awards are counted and never given a date', () => {
  const view = networkFixture();
  view.nodes.push(entity('undated', { ADA: '5' }));
  view.links.push(
    received(
      'alphagrowth',
      'undated',
      { ADA: '5' },
      { firstDate: null, lastDate: null, undated: 2 },
    ),
  );
  open('entity:undated', view);
  const source = section('Awards by source').getByRole('listitem');
  expect(source).toHaveTextContent('2 awards without a date');
  expect(source).not.toHaveTextContent(/20\d\d/);
});

test('single awards that cannot be read leave the other facts, and can be tried again', async () => {
  fetcher.mockResolvedValueOnce(new Response('', { status: 503 }));
  open('entity:acme');
  expect(
    await screen.findByText('We could not load the single awards.'),
  ).toBeVisible();
  expect(section('People').getByText('Ada Sample')).toBeVisible();
  fetcher.mockImplementation(async () =>
    Response.json({
      ...awards(award('one', '1', null)),
      sources: [{ source: 'amaru', availability: 'unavailable' }],
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Award one')).toBeVisible();
  expect(screen.getByText('Amaru could not be read just now.')).toBeVisible();
});

test('a person shows each public role with its source and the day it was read, and how to correct it', () => {
  const view = networkFixture();
  view.links.push({
    kind: 'role',
    from: 'person:ada-sample',
    to: 'entity:beacon',
    role: 'board_member',
    startedOn: '2024-05-06',
    endedOn: null,
    source: {
      basis: 'published',
      recordedOn: '2026-12-30',
      urls: ['https://example.org/board'],
    },
  });
  const person = view.nodes.find(({ id }) => id === 'person:ada-sample')!;
  Object.assign(person, {
    links: [
      {
        url: 'https://social.example/ada',
        source: { basis: 'published', recordedOn: '2026-12-30', urls: [] },
      },
    ],
  });
  open('person:ada-sample', view);
  const roles = section('Public roles').getAllByRole('listitem');
  expect(roles).toHaveLength(2);
  expect(roles[0]).toHaveTextContent('Founder of Acme');
  expect(roles[1]).toHaveTextContent('Since 6 May 2024');
  expect(roles[1]).toHaveTextContent('Source read on 30 December 2026');
  for (const role of roles)
    expect(
      within(role).getByRole('link', { name: /Source: example.org/ }),
    ).toBeVisible();
  expect(
    section('Public links').getByRole('link', { name: /social\.example/ }),
  ).toHaveAttribute('href', 'https://social.example/ada');
  expect(
    screen.getByText(
      'The company or an enacted proposal names them in this role.',
    ),
  ).toBeVisible();
  const mail = new URL(
    screen
      .getByRole('link', { name: 'Correct or remove this record' })
      .getAttribute('href')!,
  );
  expect(mail.protocol + mail.pathname).toBe('mailto:hello@1694.io');
  expect(mail.searchParams.get('body')).toContain(
    'view=network&node=person%3Aada-sample',
  );
  expect(fetcher).not.toHaveBeenCalled();
});

test('a funding source shows its own totals and every entity it funded', () => {
  const view = networkFixture();
  for (let i = 0; i < 12; i++) {
    view.nodes.push(entity(`team-${i}`));
    view.links.push(received('cardano-treasury', `team-${i}`));
  }
  open('funder:cardano-treasury', view);
  expect(
    section('Given to these entities').getByText(/12[.,]07/),
  ).toBeVisible();
  const funded = section('Entities it funded');
  expect(funded.getAllByRole('listitem')).toHaveLength(10);
  fireEvent.click(funded.getByRole('button', { name: 'Show all 15' }));
  expect(funded.getAllByRole('listitem')).toHaveLength(15);
  fireEvent.click(funded.getByRole('button', { name: 'Acme' }));
  expect(onOpen).toHaveBeenCalledWith('entity:acme');
  expect(
    section('Who administers its awards').getByRole('button', {
      name: 'Intersect',
    }),
  ).toBeVisible();
});

test('a funding source that could not be read shows no amount', () => {
  const view = networkFixture();
  const funder = view.nodes.find(({ id }) => id === 'funder:project-catalyst')!;
  Object.assign(funder, { awards: null, totals: undefined });
  view.links = [];
  open(funder.id, view);
  expect(
    screen.getByText('The amounts could not be read just now.'),
  ).toBeVisible();
  expect(document.body).not.toHaveTextContent('₳');
});

test('a funding source that is an entity names what could not be read for it, and asks for no single awards', () => {
  const view = networkFixture();
  const funder = view.nodes.find(({ id }) => id === 'funder:intersect-grants')!;
  Object.assign(funder, { unavailable: ['project-catalyst'] });
  open(funder.id, view);
  expect(section('Awards by source').getAllByRole('listitem')).toHaveLength(2);
  expect(
    screen.getByText('Project Catalyst could not be read just now.'),
  ).toBeVisible();
  // Its record is on its group page, so the API has no list of them.
  expect(screen.queryByRole('heading', { name: 'Single awards' })).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
});

test('a funding source without a published amount has no empty list', () => {
  const view = networkFixture();
  const funder = view.nodes.find(({ id }) => id === 'funder:amaru')!;
  Object.assign(funder, { totals: [], notPublished: 3 });
  open(funder.id, view);
  const given = section('Given to these entities');
  expect(given.queryByRole('list')).toBeNull();
  expect(given.getByText(/^3 awards ·/)).toBeVisible();
});
