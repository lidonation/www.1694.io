import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProfileOverviewContext } from '@/components/dreps/profile/ProfileFrame';
import { ProfilePageClient } from '@/components/profiles/ProfilePageClient';
import type { SingleDRep } from '../../../types/api';

vi.mock('@/components/atoms/DynamicDRepProfileCard', () => ({
  default: () => <div data-testid="profile-card" />,
}));
vi.mock('@/components/entities/EntityLinkBlock', () => ({
  EntityLinkBlock: ({ name, slug }: { name: string; slug: string }) => (
    <a href={slug}>{name}</a>
  ),
}));
vi.mock('@/components/profiles/DRepVotingPowerHistory', () => ({
  PreviewDRepVotingPowerHistory: ({ credential }: { credential: string }) => (
    <div data-testid="voting-power-history">{credential}</div>
  ),
}));

function renderProfile(drep: Partial<SingleDRep>, drepId = 'drep1example') {
  return render(
    <ProfileOverviewContext
      value={{
        drep: drep as SingleDRep,
        drepId,
        frame: {} as never,
      }}
    >
      <ProfilePageClient showVotingPowerHistory />
    </ProfileOverviewContext>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('DRep profile entity link', () => {
  it('leads to the linked entity, and to nothing when the DRep has no link', () => {
    const { unmount } = renderProfile({
      type: 'drep',
      entity: { slug: 'org', name: 'Org', kind: 'organisation' },
    } as Partial<SingleDRep>);
    expect(screen.getByRole('link', { name: 'Org' })).toHaveAttribute(
      'href',
      'org',
    );
    unmount();
    renderProfile({ type: 'drep' } as Partial<SingleDRep>);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });
});

describe('DRep profile voting-power history placement', () => {
  it('shows the history beside the profile card without duplicate sibling keys', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    renderProfile({ view: 'drep1typed', type: 'drep' } as Partial<SingleDRep>);
    expect(screen.getByTestId('profile-card')).toBeInTheDocument();
    expect(screen.getByTestId('voting-power-history')).toHaveTextContent(
      'drep1typed',
    );
    expect(
      error.mock.calls.some((call) => String(call[0]).includes('same key')),
    ).toBe(false);
  });

  it('never offers history for an automatic voting option', () => {
    renderProfile({
      view: 'drep_always_abstain',
      type: 'voting_option',
    } as Partial<SingleDRep>);
    expect(screen.getByTestId('profile-card')).toBeInTheDocument();
    expect(
      screen.queryByTestId('voting-power-history'),
    ).not.toBeInTheDocument();
  });
});
