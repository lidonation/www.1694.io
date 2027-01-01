import { expect, test, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { NetworkList } from '@/components/entities/network/NetworkList';
import { programmeNames, type AwardSource } from '@/lib/entityBodyOfWork';
import type { NetworkView } from '@/lib/entityNetwork';
import { filterNetwork, nodeName } from '@/lib/entityNetworkView';
import en from '../../../../../messages/en.json';
import {
  entity,
  networkFixture,
  received,
} from '../../../lib/entityNetworkFixture';

const treasuryName = en.entityBodyOfWork.sources.treasury;
const sourceName = (source: AwardSource) =>
  source === 'cardano-treasury' ? treasuryName : programmeNames[source];
const treasuryGroup = () => within(group(new RegExp(`^${treasuryName}`)));

const onOpen = vi.fn();
function open(view: NetworkView = networkFixture(), q = '') {
  const shown = filterNetwork(view, { q }, sourceName, true);
  const result = render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <NetworkList
        shown={shown}
        currency="ADA"
        searching={q !== ''}
        onOpen={onOpen}
      />
    </NextIntlClientProvider>,
  );
  return { ...result, shown };
}
const group = (name: RegExp) =>
  screen
    .getByRole('button', { name })
    .closest<HTMLElement>('[data-network-group]')!;
const openAll = () => {
  for (const closed of screen.queryAllByRole('button', { expanded: false }))
    if (!closed.hasAttribute('disabled')) fireEvent.click(closed);
};

test('the list has every node and link of the picture, and the entities without a link', () => {
  const { container, shown } = open();
  openAll();
  for (const node of [...shown.nodes, ...shown.unlinked])
    expect(container).toHaveTextContent(nodeName(node, sourceName));
  // One person's roles share a row, and each has its own line.
  expect(container.querySelectorAll('[data-link]')).toHaveLength(
    shown.links.length,
  );
  expect(
    within(group(/^No award or link on record/)).getByRole('button', {
      name: 'Quiet',
    }),
  ).toBeVisible();
});

test('only the first group is open, and a button opens another', () => {
  open();
  expect(
    screen.getAllByRole('button', { expanded: true }).map((b) => b.textContent),
  ).toEqual([`${treasuryName}Funded 3 · 1 administers awards`]);
  fireEvent.click(screen.getByRole('button', { name: /^Intersect.*Funded/ }));
  fireEvent.click(
    within(group(/^Intersect.*Funded/)).getByRole('button', { name: 'Sundae' }),
  );
  expect(onOpen).toHaveBeenCalledWith('entity:sundae');
});

test('awards received and administered are two lines, and an administered one has no amount', () => {
  open();
  const rows = treasuryGroup()
    .getAllByRole('listitem')
    .map((row) => row.textContent)
    .filter((text) => text?.startsWith(programmeNames['intersect-grants']));
  expect(rows).toEqual([
    expect.stringContaining('Administers 73 awards for othersPaid to others'),
    expect.stringMatching(/Received 1 award₳\s5\.00 withdrawn$/),
  ]);
});

test('a relationship and a role read in the right direction, with a source', () => {
  open();
  openAll();
  const related = group(/^Related entities/);
  expect(related).toHaveTextContent('Acme is an investor in Beacon');
  const people = group(/^People/);
  expect(people).toHaveTextContent('1 person, 1 public role');
  expect(people).toHaveTextContent('Founder of Acme');
  expect(
    within(people).getByRole('link', { name: /example\.org/ }),
  ).toHaveAttribute('href', 'https://example.org/founder');
});

test('a Catalyst award of a team says that its split is not published', () => {
  open();
  openAll();
  expect(group(/^Project Catalyst/)).toHaveTextContent('Split not published');
});

test('a long group shows ten rows, then all of them', () => {
  const view = networkFixture();
  for (let i = 0; i < 12; i += 1) {
    view.nodes.push(entity(`more-${i}`));
    view.links.push(received('cardano-treasury', `more-${i}`));
  }
  open(view);
  const treasury = treasuryGroup();
  expect(treasury.getAllByRole('listitem')).toHaveLength(10);
  fireEvent.click(treasury.getByRole('button', { name: 'Show all 16' }));
  expect(treasury.getAllByRole('listitem')).toHaveLength(16);
});

test('a search opens the groups that hold what it found', () => {
  open(networkFixture(), 'sundae');
  expect(
    screen.queryByRole('button', { expanded: false, name: /Intersect/ }),
  ).toBeNull();
  expect(screen.getAllByRole('button', { name: 'Sundae' })).toHaveLength(2);
});
