import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { ActionOrigin } from '@/components/governance/GovernanceActionFunding';
import { GovernanceActionDetail } from '@/components/governance/GovernanceActionDetail';
import { ActionIdentity } from '@/components/governance/GovernanceActionIdentity';
import { ProposalPage } from '@/components/proposals/ProposalPage';
import { FigureStub } from '@/components/budget/FigureStub';
import { EntityTile } from '@/components/entities/EntityTile';
import { governanceActionDetailRecord } from '@/services/requests/governanceActionDetail.contract';
import { governanceActionRef } from '@/lib/governanceActionId';
import { detailFromEnvelope } from '@/lib/proposalDetail';
import type { EntityAttribution } from '@/lib/entityAttribution';
import action from '../../../../cypress/fixtures/governance-action-route.json';
import { envelope } from '@/dev/fixtures/proposalDetail';
import { renderUi, expectNoAxeViolations } from '../ui/helpers';

vi.mock('@/components/votingCenter/useVotingCenter', () => ({
  useAccountBoundSession: () => ({ session: { data: null } }),
}));

vi.mock('@/navigation', async (original) => ({
  ...(await original<typeof import('@/navigation')>()),
  useRouter: () => ({ refresh: vi.fn() }),
}));
const entity: EntityAttribution = {
  slug: 'kijani-labs',
  name: 'Kijani Labs',
  status: 'claimed_wallet_linked',
  logo: null,
  tie: { basis: 'action_metadata', recordedOn: '2026-12-01' },
};
const record = () =>
  governanceActionDetailRecord.parse(structuredClone(action.record));

test.each([
  ['action_metadata', 'Tied to this action by its own metadata'],
  ['public_record', 'Tied to this action by the public record'],
  ['lido_nation', 'Tied to this action by a person at Lido Nation'],
] as const)(
  'action origin names entity first with %s basis',
  async (basis, words) => {
    const r = record();
    const { container } = renderUi(
      <ActionOrigin
        origin={r.origin}
        entity={{ ...entity, tie: { ...entity.tie, basis } }}
      />,
    );
    const region = screen.getByRole('region', { name: 'Where it came from' });
    const line = region.querySelector('[data-entity-line]')!;
    expect(line).toBe(region.querySelector('h2')!.nextElementSibling);
    expect(
      within(region).getByRole('link', {
        name: 'Entity: Kijani Labs, Claimed · wallet linked',
      }),
    ).toHaveAttribute(
      'href',
      '/en/cardano-treasury-funded-entities/kijani-labs',
    );
    expect(within(region).getByText(words)).toBeVisible();
    await expectNoAxeViolations(container);
  },
);

test('no entity adds no line and identity never makes a claim about attribution', () => {
  const r = record();
  const { container } = renderUi(
    <>
      <ActionOrigin origin={r.origin} entity={null} />
      <ActionIdentity record={r} />
    </>,
  );
  expect(container.querySelector('[data-entity-line]')).toBeNull();
  expect(
    screen.queryByText('No entity has claimed this action.'),
  ).not.toBeInTheDocument();
  expect(screen.queryByText('Entity behind it')).not.toBeInTheDocument();
});

test.each(['unclaimed', 'claimed', 'claimed_wallet_linked'] as const)(
  'proposal names its own %s entity directly after title',
  (status) => {
    const detail = detailFromEnvelope(envelope)!;
    detail.record!.entity = { ...entity, status };
    const { container } = renderUi(
      <ProposalPage
        id="20"
        result={{ status: 'found', value: detail }}
        onRetry={vi.fn()}
      />,
    );
    const title = screen.getByRole('heading', { level: 1 });
    expect(title.nextElementSibling).toBe(
      container.querySelector('[data-entity-line]'),
    );
    const link = screen.getByRole('link', {
      name: /Submitted by: Kijani Labs,/,
    });
    expect(link).toHaveAttribute(
      'href',
      '/en/cardano-treasury-funded-entities/kijani-labs',
    );
    expect(container.querySelector('[data-entity-line]')).not.toHaveTextContent(
      'Tied to',
    );
  },
);

test('unattributed proposal inserts no line or wrapper after its title', () => {
  const detail = detailFromEnvelope(envelope)!;
  detail.record!.entity = null;
  const { container } = renderUi(
    <ProposalPage
      id="20"
      result={{ status: 'found', value: detail }}
      onRetry={vi.fn()}
    />,
  );
  expect(container.querySelector('[data-entity-line]')).toBeNull();
  expect(screen.queryByText('Submitted by')).not.toBeInTheDocument();
});

test('card stub opens entity profile without changing profile-page wallet/claim actions', () => {
  renderUi(
    <FigureStub
      metric="Awarded"
      state="not-published"
      entity={{ slug: entity.slug, name: entity.name, status: 'unclaimed' }}
      destination="profile"
    />,
  );
  expect(
    screen.getByRole('link', { name: 'View profile of Kijani Labs' }),
  ).toHaveAttribute('href', '/en/cardano-treasury-funded-entities/kijani-labs');
  expect(screen.queryByText(/Claim this profile/)).not.toBeInTheDocument();
});

test('attribution renders both permitted logos for CSS to swap, so server and client markup match', async () => {
  const { updatePreferences, resetPreferences } =
    await import('@/lib/preferences/store');
  const permitted = {
    ...entity,
    logo: {
      light: '/images/funding-groups/kijani.png',
      dark: '/images/funding-groups/kijani-dark.png',
      icon: null,
      permission: 'Written permission',
    },
  };
  const r = record();
  const logos = () =>
    Array.from(
      document.querySelectorAll('[data-entity-tile="logo"]'),
      (img) => [img.getAttribute('data-logo-theme'), img.getAttribute('src')],
    );
  const expected = [
    ['light', permitted.logo.light],
    ['dark', permitted.logo.dark],
  ];
  try {
    for (const theme of ['light', 'dark'] as const) {
      updatePreferences({ theme });
      const { unmount } = renderUi(
        <ActionOrigin origin={r.origin} entity={permitted} />,
      );
      expect(logos()).toEqual(expected);
      unmount();
    }
  } finally {
    resetPreferences();
  }
  const { unmount } = renderUi(
    <ActionOrigin origin={r.origin} entity={entity} />,
  );
  expect(screen.getByText('KL')).toBeVisible();
  unmount();
});

test('a failing themed logo falls back to initials for both themes', () => {
  const { container } = renderUi(
    <EntityTile
      name="Kijani Labs"
      logoUrl="/images/funding-groups/kijani.png"
      darkLogoUrl="/images/funding-groups/kijani-dark.png"
    />,
  );
  fireEvent.error(container.querySelector('[data-logo-theme="dark"]')!);
  expect(container.querySelector('[data-entity-tile="logo"]')).toBeNull();
  expect(screen.getByText('KL')).toBeVisible();
});

test('the full action page takes attribution only from its identity record', () => {
  const r = record();
  r.identity.entity = entity;
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  const actionRef = governanceActionRef(r.id);
  client.setQueryData(['public-network-sentiment', actionRef], {
    action: actionRef,
    network: null,
    pool: null,
  });
  renderUi(
    <QueryClientProvider client={client}>
      <GovernanceActionDetail
        record={r}
        labels={{
          home: 'Home',
          proposals: 'Proposals',
          onChain: 'On chain',
          action: 'Action',
          votes: 'Votes',
        }}
        copyUrl="https://www.1694.io/en/test"
      />
    </QueryClientProvider>,
  );
  const origin = screen.getByRole('region', { name: 'Where it came from' });
  const link = within(origin).getByRole('link', {
    name: 'Entity: Kijani Labs, Claimed · wallet linked',
  });
  expect(link.parentElement).toHaveAttribute('translate', 'no');
  expect(
    within(screen.getByRole('region', { name: 'Identity' })).queryByText(
      'Kijani Labs',
    ),
  ).toBeNull();
});
