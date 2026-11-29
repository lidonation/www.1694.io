import { fireEvent, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { renderUi, expectNoAxeViolations } from './components/ui/helpers';
import { DRepProfile } from '@/components/profiles/DRepProfile';
import type { SingleDRep } from '../../types/api';
const drep = {
  view: 'drep1test',
  chain_id: 'ab'.repeat(28),
  type: 'drep',
  active: true,
  voting_power: '12',
  live_stake: '13',
  delegation_vote_count: '4',
} as SingleDRep;
const delegate = vi.fn();
const retry = vi.fn();
function show(props: Partial<Parameters<typeof DRepProfile>[0]> = {}) {
  return renderUi(
    <DRepProfile
      drep={drep}
      metadataState={{ kind: 'absent' }}
      onDelegate={delegate}
      onRetryMetadata={retry}
      {...props}
    />,
  );
}
test('absence retains chain identity, figures and delegation', () => {
  show();
  expect(screen.getByText('No details published')).toBeInTheDocument();
  expect(screen.getByText('drep1test')).toBeInTheDocument();
  expect(screen.getByText('Voting power')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Delegate' })).toBeInTheDocument();
});
test('failed requests can retry, malformed details cannot', () => {
  const v = show({ metadataState: { kind: 'failed', retryable: true } });
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(retry).toHaveBeenCalledOnce();
  v.unmount();
  show({ metadataState: { kind: 'malformed' } });
  expect(screen.getByText('Details could not load')).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Try again' }),
  ).not.toBeInTheDocument();
});
test('metadata loading retains chain information', () => {
  show({ metadataState: { kind: 'loading' } });
  expect(screen.getByText('Loading profile details')).toHaveTextContent(
    'Loading profile details',
  );
  expect(screen.getByText('drep1test')).toBeInTheDocument();
});
test('retirement forces inactive and preserves the retired delegate path', () => {
  show({ drep: { ...drep, retired: true, active: true } });
  expect(screen.getByText('Retired')).toBeInTheDocument();
  expect(screen.getByText('Inactive')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Delegate' }));
  expect(delegate).toHaveBeenCalled();
});
test.each(['drep_always_abstain', 'drep_always_no_confidence'])(
  'automatic %s has no person-only controls or figures',
  (view) => {
    show({
      drep: { ...drep, view, type: 'voting_option' },
      ownerContent: <button>Edit profile</button>,
      participation: <p>Participation</p>,
    });
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    expect(screen.getByText(/not a person/)).toBeInTheDocument();
    expect(screen.queryByText('drep1test')).not.toBeInTheDocument();
    expect(screen.queryByText('Participation')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /copy|Edit/i }),
    ).not.toBeInTheDocument();
  },
);
test('script kind suppresses all owner content without calling it verified', () => {
  show({
    drep: { ...drep, type: 'scripted' },
    ownerContent: <button>Claim profile</button>,
  });
  expect(screen.getByText('Script-based')).toBeInTheDocument();
  expect(screen.queryByText('Verified')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: /Claim/i }),
  ).not.toBeInTheDocument();
});
test('known delegation alone shows Your DRep', () => {
  const v = show({ isDelegated: true });
  expect(screen.getByText('Your DRep')).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Delegate' }),
  ).not.toBeInTheDocument();
  v.unmount();
  show();
  expect(screen.queryByText('Your DRep')).not.toBeInTheDocument();
});
test('broken image falls back to initials and long identity remains complete', () => {
  const name = 'Ada Lovelace'.repeat(30);
  show({
    metadataState: {
      kind: 'present',
      body: {
        givenName: name,
        image: { contentUrl: 'https://example.org/picture.png' },
      },
    },
  });
  expect(screen.getByRole('img', { name: /picture/i })).toHaveAccessibleName(
    expect.stringContaining(name),
  );
  fireEvent.error(screen.getByRole('img', { name: /picture/i }));
  expect(screen.getByText('AL')).toBeInTheDocument();
});
test('state surface has no automated accessibility violations', async () => {
  const { container } = show();
  await expectNoAxeViolations(container);
});

test('untrusted links stay text and authored headings cannot add a page H1', () => {
  show({
    metadataState: {
      kind: 'present',
      body: {
        objectives: '# Authored heading\n\n<script>alert(1)</script>',
        references: [
          { label: 'Unsafe', uri: 'javascript:alert(1)' },
          { label: 'Data link', uri: 'data:text/html,unsafe' },
          { label: 'Safe source', uri: 'https://example.org/source' },
        ],
      },
    },
  });
  // The frame owns the page's only h1; nothing inside the profile adds one.
  expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
  expect(
    screen.queryByRole('link', { name: 'Unsafe' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('link', { name: 'Data link' }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Safe source' })).toHaveAttribute(
    'href',
    'https://example.org/source',
  );
});

test('keeps IPFS picture URIs on the existing media proxy rather than discarding them', () => {
  const image = 'ipfs://bafyexamplecid';
  show({
    metadataState: {
      kind: 'present',
      body: { givenName: 'Ada Lovelace', image: { contentUrl: image } },
    },
  });
  expect(screen.getByRole('img', { name: /profile picture/ })).toHaveAttribute(
    'src',
    `/dreps/media?assetUrl=${encodeURIComponent(image)}`,
  );
});
test('chain figures use grouped numbers and treat unusable values as unavailable', () => {
  show({
    drep: {
      ...drep,
      voting_power: '1234567.5',
      live_stake: 'not-a-number',
      delegation_vote_count: '4321',
    } as SingleDRep,
  });
  expect(screen.getByText('₳ 1,234,567.5')).toBeInTheDocument();
  expect(screen.getByText('4,321')).toBeInTheDocument();
  expect(screen.getByText('Not available')).toBeInTheDocument();
});
