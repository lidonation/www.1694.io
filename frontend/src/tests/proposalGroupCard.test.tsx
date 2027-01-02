import { useState } from 'react';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { createAgent } from '@ui-sdk/react/agent';
import { ProposalGroupCard } from '@/components/proposals/ProposalGroupCard';
import { renderUi, expectNoAxeViolations } from './components/ui/helpers';
import catalogue from '../../../backend/src/funding-groups/data/catalogue.json';
import {
  fundingGroupSchema,
  fundingCycleSchema,
  logoPlate,
} from '@/lib/fundingGroups';
import { recordHandoff } from '@/lib/external/recordHandoff';
const groups = catalogue.groups.map((group) =>
  fundingGroupSchema.parse({
    ...group,
    cycles: catalogue.cycles
      .filter((c) => c.groupSlug === group.slug)
      .map((c) => ({ ...c, hasRecords: true })),
    defaultCycle:
      catalogue.cycles.filter((c) => c.groupSlug === group.slug).at(-1)?.slug ??
      null,
  }),
);
const cycle = fundingCycleSchema.parse({
  group: catalogue.groups[0],
  cycle: catalogue.cycles[0],
}).cycle;

test.each(groups)(
  '$name has the data identity, fallback, optional handoffs and no closed-menu axe violations',
  async (group) => {
    const { container } = renderUi(
      <ProposalGroupCard
        group={group}
        groups={groups}
        cycles={group.slug === groups[0].slug ? [cycle] : []}
        selected={group.defaultCycle ? [group.defaultCycle] : []}
        onChange={vi.fn()}
      />,
    );
    expect(
      screen.getByRole('heading', { level: 2, name: group.name }),
    ).toBeVisible();
    expect(screen.getByText(group.kindLabel)).toBeVisible();
    for (const image of container.querySelectorAll('img')) {
      expect(image).toHaveAttribute('alt', '');
      fireEvent.error(image);
    }
    expect(screen.getByRole('heading', { name: group.name })).toBeVisible();
    const button = group.participation
      ? container.querySelector(`a[href="${group.participation.url}"]`)
      : null;
    if (group.participation) {
      expect(button).toHaveAttribute('href', group.participation.url);
      expect(button).toHaveAttribute('target', '_blank');
      expect(button).toHaveAttribute('rel', 'noopener noreferrer');
    } else expect(container.querySelector('a.bg-action-primary')).toBeNull();
    if (group.relatedOrganisation)
      expect(
        screen.getByRole('link', { name: /A project of: PRAGMA/ }),
      ).toHaveAttribute('href', 'https://pragma.io/');
    await expectNoAxeViolations(container);
  },
);
test('lists the sources of every cycle once, with the latest read', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const [source] = cycle.sources;
  const withSources = (slug: string, sources: typeof cycle.sources) => ({
    ...cycle,
    slug,
    sources,
  });
  const register = (name: string) => ({
    ...source,
    key: 'register',
    label: `Register ${name}`,
    url: `https://example.org/${name}`,
    readAt: '2026-01-01',
  });
  renderUi(
    <ProposalGroupCard
      group={groups[0]}
      groups={groups}
      cycles={[
        withSources('one', [
          { ...source, readAt: '2026-12-28' },
          register('one'),
        ]),
        withSources('two', [
          { ...source, readAt: '2026-11-19' },
          register('two'),
        ]),
      ]}
      selected={['one', 'two']}
      onChange={vi.fn()}
    />,
  );
  expect(screen.getByText(/December\s28/)).toBeVisible();
  act(() => fireEvent.click(screen.getByRole('button', { name: 'Sources' })));
  expect(
    within(screen.getByRole('dialog')).getAllByRole('listitem'),
  ).toHaveLength(3);
  expect(log.mock.calls.flat().join(' ')).not.toContain('same key');
  log.mockRestore();
});

// The page owns the selection: like it, the harness applies a group change so
// the controlled select settles instead of reverting under the agent.
function ControlledCard({
  onChange,
}: {
  onChange: (key: string, value: string) => void;
}) {
  const [slug, setSlug] = useState(groups[0].slug);
  const group = groups.find((g) => g.slug === slug) ?? groups[0];
  return (
    <ProposalGroupCard
      group={group}
      groups={groups}
      cycles={group.slug === catalogue.cycles[0].groupSlug ? [cycle] : []}
      selected={[
        group.slug === catalogue.cycles[0].groupSlug
          ? cycle.slug
          : group.defaultCycle!,
      ]}
      onChange={(key, value) => {
        onChange(key, value);
        if (key === 'group') setSlug(value);
      }}
    />
  );
}
test('menus and sources work by keyboard with focus return and named agent controls', async () => {
  const change = vi.fn();
  const { container } = renderUi(<ControlledCard onChange={change} />);
  const agent = createAgent();
  expect(agent.snapshot().map((c) => c.label)).toEqual(
    expect.arrayContaining(['Group', 'Cycle', 'Sources']),
  );
  const trigger = screen.getByRole('combobox', { name: 'Group' });
  trigger.focus();
  act(() => fireEvent.keyDown(trigger, { key: 'ArrowDown' }));
  expect(screen.getByRole('listbox')).toBeVisible();
  expect(screen.queryByRole('option', { name: 'PRAGMA' })).toBeNull();
  await expectNoAxeViolations(container);
  act(() => fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' }));
  expect(trigger).toHaveFocus();
  await act(async () => {
    const result = await agent.act({
      steps: [{ ref: 'Group', action: 'setValue', args: ['amaru'] }],
    });
    expect(result.ok).toBe(true);
  });
  expect(change).toHaveBeenCalledWith('group', 'amaru');
  screen.getByRole('button', { name: 'Sources' }).focus();
  fireEvent.click(screen.getByRole('button', { name: 'Sources' }));
  expect(await screen.findByRole('dialog', { name: 'Sources' })).toBeVisible();
  await expectNoAxeViolations(container);
  fireEvent.click(screen.getByRole('button', { name: 'Close sources' }));
  expect(screen.getByRole('button', { name: 'Sources' })).toHaveFocus();
});
test('editorial handoffs reject unsafe protocols and distinguish internal organisation pages', () => {
  expect(recordHandoff('javascript:alert(1)', 'x')).toBeUndefined();
  expect(recordHandoff('https://user:pass@example.com', 'x')).toBeUndefined();
  expect(
    recordHandoff('https://www.1694.io/cardano-mbos-groups/pragma', 'PRAGMA'),
  ).toMatchObject({ href: '/cardano-mbos-groups/pragma', external: false });
});

test('an internal-looking double-slash path cannot become a network-relative navigation', () => {
  expect(
    recordHandoff('https://www.1694.io//elsewhere.example/path', 'x'),
  ).toMatchObject({
    href: 'https://www.1694.io//elsewhere.example/path',
    external: true,
  });
});

test('logo plates follow the catalogue treatment for every group', () => {
  expect(groups.map((g) => [g.slug, logoPlate(g.logo.lightTreatment)])).toEqual(
    [
      ['intersect', 'light'],
      ['amaru', 'light'],
      ['cardano-builder-dao', 'dark'],
      ['alphagrowth', 'dark'],
    ],
  );
});
