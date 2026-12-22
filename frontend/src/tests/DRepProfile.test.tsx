import { fireEvent, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { renderUi, expectNoAxeViolations } from './components/ui/helpers';
import { DRepProfile } from '@/components/profiles/DRepProfile';
import { convertHexToCIP129 } from '@/lib';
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
test('the same ID is not repeated as a legacy identifier', () => {
  show({
    drep: { ...drep, view: convertHexToCIP129(false, drep.chain_id!) },
  });
  expect(screen.getByRole('button', { name: /^Copy DRep ID/ })).toBeVisible();
  expect(screen.queryByText('Legacy ID')).not.toBeInTheDocument();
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
    });
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    expect(
      screen.getByText(/This automatic option has no scorecard/),
    ).toBeInTheDocument();
    expect(screen.queryByText('drep1test')).not.toBeInTheDocument();
    expect(screen.queryByText('Participation')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /copy|Edit/i }),
    ).not.toBeInTheDocument();
  },
);
test('the header and the scorecard show one participation state', () => {
  const data = {
    participation: 41,
    total_actions: 46,
    non_participation: 5,
    rate: 89.13,
    reason: null,
    window: { kind: 'since_registration', registration_epoch: 500 },
  } as const;
  const ready = show({ participation: { data } });
  expect(screen.getAllByText('89.13%')).toHaveLength(2);
  ready.unmount();
  const loading = show({ participation: { loading: true } });
  expect(screen.getAllByText('Loading participation…')).toHaveLength(2);
  loading.unmount();
  const failed = show({ participation: { failed: true } });
  expect(screen.getAllByText('Participation could not load.')).toHaveLength(2);
  failed.unmount();
  show({
    participation: {
      data: {
        participation: null,
        total_actions: null,
        non_participation: null,
        rate: null,
        reason: 'history_unverified',
        window: { kind: 'since_registration', registration_epoch: null },
      },
    },
  });
  expect(screen.getAllByText('Checking history')).toHaveLength(2);
});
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
  expect(screen.getByRole('link', { name: /Safe source/ })).toHaveAttribute(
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
  expect(
    screen.getByRole('img', { name: '₳\u00a01,234,567.50' }),
  ).toBeInTheDocument();
  expect(screen.getByText('4,321')).toBeInTheDocument();
  expect(screen.getByText('Not available')).toBeInTheDocument();
});

test('known statements are ordered and extra fields remain under Other details with a safe source', () => {
  show({
    drep: { ...drep, metadata_url: 'https://example.org/metadata.json' },
    metadataState: {
      kind: 'present',
      body: {
        givenName: '山田 太郎',
        qualifications: 'Research',
        objectives: 'Open governance',
        motivations: 'Participation',
        bio: 'Biography',
        extraFact: 'Additional fact',
        references: [{ label: 'Website', uri: 'https://example.org/ada' }],
      },
    },
  });
  expect(
    screen.getByRole('heading', { name: 'Other details' }),
  ).toBeInTheDocument();
  expect(screen.getByText('https://example.org/ada')).toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: /View metadata file/ }),
  ).toHaveAttribute('href', 'https://example.org/metadata.json');
  const headings = screen.getAllByRole('heading').map((h) => h.textContent);
  expect(headings.indexOf('Objectives')).toBeLessThan(
    headings.indexOf('Motivations'),
  );
  expect(headings.indexOf('Other details')).toBeLessThan(
    headings.indexOf('Scorecard'),
  );
  expect(headings.indexOf('Scorecard')).toBeLessThan(headings.indexOf('Links'));
  expect(headings.indexOf('Links')).toBeLessThan(
    headings.indexOf('Where this comes from'),
  );
});
test('no authored name uses a dash avatar rather than invented initials', () => {
  show();
  expect(screen.getByText('—')).toBeInTheDocument();
});

test.each(['light', 'dark'])(
  'complete authored profile passes automated semantics checks in %s',
  async (theme) => {
    const { container } = show({
      metadataState: {
        kind: 'present',
        body: {
          givenName: 'Ada',
          objectives: 'Readable governance',
          motivations: 'Participation',
          qualifications: 'Research',
          bio: 'Biography',
          references: [{ label: 'Website', uri: 'https://example.org/ada' }],
        },
      },
    });
    container.setAttribute('data-theme', theme);
    await expectNoAxeViolations(container);
  },
);
test.each(['automatic', 'retired'])(
  'treasury is not offered for %s',
  (kind) => {
    show({
      drep: {
        ...drep,
        ...(kind === 'automatic'
          ? { view: 'drep_always_abstain', type: 'voting_option' }
          : { retired: true }),
      },
    });
    expect(
      screen.queryByRole('heading', {
        name: 'Treasury withdrawals that passed',
      }),
    ).not.toBeInTheDocument();
  },
);
test('invalid metadata source cannot become an actionable link', () => {
  show({
    drep: { ...drep, metadata_url: 'javascript:alert(1)' },
    metadataState: { kind: 'present', body: { objectives: 'Readable' } },
  });
  expect(
    screen.queryByRole('link', { name: /View metadata file/ }),
  ).not.toBeInTheDocument();
});

test('a chain-only name labels the copy control as it does the picture', () => {
  show({ drep: { ...drep, drep_name: 'Chain Name' } as SingleDRep });
  expect(
    screen.getAllByRole('button', { name: /Copy DRep ID Chain Name/ }).length,
  ).toBeGreaterThan(0);
  expect(screen.getByText('CN')).toBeInTheDocument();
});
test('JSON-LD extension values show their text and the source is not endorsed', () => {
  show({
    drep: { ...drep, metadata_url: 'https://example.org/metadata.json' },
    metadataState: {
      kind: 'present',
      body: { objectives: 'Readable', motto: { '@value': 'Plain motto' } },
    },
  });
  expect(screen.getByText('Plain motto')).toBeInTheDocument();
  expect(screen.queryByText(/@value/)).not.toBeInTheDocument();
  expect(
    screen.getByRole('link', { name: /View metadata file/ }),
  ).toHaveAttribute('rel', 'noopener noreferrer nofollow ugc');
});

test('tab content reuses identity, delegation and figures without rendering Profile details', () => {
  show({
    content: <div>Votes tab fixture</div>,
    frame: {
      heading: <h1>Ada Lovelace</h1>,
      navigation: <nav aria-label="Profile sections">Votes</nav>,
      sectionTitle: 'Votes',
    },
  });
  expect(screen.getByText('Votes tab fixture')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    'Ada Lovelace',
  );
  expect(screen.getByRole('button', { name: 'Delegate' })).toBeInTheDocument();
  expect(screen.getByText('Voting power')).toBeInTheDocument();
  expect(screen.queryByText('No details published')).not.toBeInTheDocument();
});

test('the frame band renders above the tab navigation', () => {
  show({
    content: <div>Notes tab fixture</div>,
    frame: {
      heading: <h1>Ada Lovelace</h1>,
      navigation: <nav aria-label="Profile sections">Notes</nav>,
      sectionTitle: 'Notes',
      band: <section aria-label="Owner band">You manage this profile</section>,
    },
  });
  const band = screen.getByRole('region', { name: 'Owner band' });
  const nav = screen.getByRole('navigation', { name: 'Profile sections' });
  expect(
    band.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});
