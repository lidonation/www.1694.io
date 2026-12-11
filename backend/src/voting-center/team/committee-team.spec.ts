import { describe, expect, it } from 'vitest';
import type {
  CommitteeChainSnapshot,
  CommitteeTeamState,
} from './committee-team.contract';
import {
  reconcileCommitteeTeam,
  committeeTeamCan,
  committeeBallotDrafts,
} from './committee-team';
import { updateTeamDraft, type TeamDraft } from './team-draft';

const approved: TeamDraft = {
  state: 'approved',
  revision: 3,
  version: 1,
  author: 'drafter',
  savedAt: '2026-12-11T12:00:00Z',
  choice: 'yes',
  rationale: 'Approved text',
  approvals: ['reviewer'],
};
const team: CommitteeTeamState = {
  network: 'preview',
  coldCredential: 'cold-script',
  hotCredential: 'old-hot-script',
  members: [
    { id: 'drafter', roles: ['drafter'], provenSignerKeyHashes: [] },
    { id: 'reviewer', roles: ['approver'], provenSignerKeyHashes: ['old-key'] },
    { id: 'retained', roles: [], provenSignerKeyHashes: ['retained-key'] },
  ],
  drafts: {
    approved,
    signing: { ...approved, state: 'signing', signingTxId: 'old-tx' },
  },
};
const chain: CommitteeChainSnapshot = {
  network: 'preview',
  coldCredential: team.coldCredential,
  hotCredential: 'new-hot-script',
  signerKeyHashes: ['new-key', 'retained-key'],
  status: { state: 'active' },
};
const operations = ['draft', 'approve', 'build', 'sign', 'invite'] as const;

describe('committee team reconciliation against a fresh chain snapshot', () => {
  it('keeps the cold identity and approved content, invalidates the old transaction once', () => {
    const result = reconcileCommitteeTeam(team, chain);
    expect(result.team.coldCredential).toBe(team.coldCredential);
    expect(result.team.hotCredential).toBe(chain.hotCredential);
    expect(result.team.drafts.approved).toEqual(approved);
    expect(result.team.drafts.signing).toEqual({ ...approved, revision: 4 });
    expect(result.discarded).toEqual([
      { txId: 'old-tx', reason: 'hot-credential-changed' },
    ]);
    expect(reconcileCommitteeTeam(result.team, chain).discarded).toEqual([]);
    expect(team.drafts.signing.state).toBe('signing');
  });

  it('removes obsolete signing powers, keeps explicit roles, and never enrolls a new key', () => {
    const result = reconcileCommitteeTeam(team, chain);
    expect(result.team.members[1]).toEqual({
      id: 'reviewer',
      roles: ['approver'],
      provenSignerKeyHashes: [],
    });
    expect(result.unjoinedSignerKeyHashes).toEqual(['new-key']);
    expect(committeeTeamCan(result, 'reviewer', 'approve')).toBe(true);
    expect(committeeTeamCan(result, 'reviewer', 'sign')).toBe(false);
    expect(committeeTeamCan(result, 'retained', 'build')).toBe(true);
    expect(committeeTeamCan(result, 'new-key', 'sign')).toBe(false);
    expect(committeeTeamCan(result, 'stranger', 'draft')).toBe(false);
  });

  it('continues using the shared approval rules, including denial of self approval', () => {
    const result = reconcileCommitteeTeam(team, chain);
    const roles = new Map(
      result.team.members.map((member) => [member.id, member.roles]),
    );
    const draft: TeamDraft = { ...approved, state: 'waiting' };
    expect(
      updateTeamDraft(
        draft,
        { type: 'approve', baseRevision: 3 },
        'reviewer',
        { roles, approvalsRequired: 1 },
        approved.savedAt,
      ),
    ).toMatchObject({ ok: true, draft: { state: 'approved' } });
    expect(
      updateTeamDraft(
        draft,
        { type: 'approve', baseRevision: 3 },
        'drafter',
        { roles, approvalsRequired: 1 },
        approved.savedAt,
      ),
    ).toEqual({ ok: false, reason: 'forbidden' });
  });

  it.each([
    'term-expired',
    'resigned',
    'removed',
    'no-hot-credential',
  ] as const)(
    'makes %s read-only for every mutation and preserves the reason/date',
    (reason) => {
      const status = {
        state: 'read-only' as const,
        reason,
        since: '2026-12-11T13:00:00Z',
      };
      const result = reconcileCommitteeTeam(team, {
        ...chain,
        hotCredential:
          reason === 'no-hot-credential' ? null : team.hotCredential,
        status,
      });
      expect(result.status).toEqual(status);
      expect(
        operations.map((operation) =>
          committeeTeamCan(result, 'retained', operation),
        ),
      ).toEqual([false, false, false, false, false]);
      expect(result.team.drafts.approved).toEqual(approved);
      expect(result.discarded).toEqual([{ txId: 'old-tx', reason }]);
      expect(() =>
        committeeBallotDrafts(result, 'retained', ['approved']),
      ).toThrow('committee_team_read_only');
    },
  );

  it('does not rotate when the current hot credential is unchanged', () => {
    const result = reconcileCommitteeTeam(team, {
      ...chain,
      hotCredential: team.hotCredential,
      signerKeyHashes: ['old-key', 'retained-key'],
    });
    expect(result.discarded).toEqual([]);
    expect(result.team.drafts.signing).toEqual(team.drafts.signing);
  });

  it('refuses another network/cold team and inconsistent active snapshots', () => {
    for (const snapshot of [
      { ...chain, network: 'mainnet' as const },
      { ...chain, coldCredential: 'another-cold' },
      { ...chain, hotCredential: null },
    ])
      expect(() => reconcileCommitteeTeam(team, snapshot)).toThrow();
  });

  it('admits only approved drafts to a signer’s ballot', () => {
    const result = reconcileCommitteeTeam(team, chain);
    expect(committeeBallotDrafts(result, 'retained', ['approved'])).toEqual([
      { id: 'approved', draft: approved },
    ]);
    expect(() =>
      committeeBallotDrafts(result, 'reviewer', ['approved']),
    ).toThrow('committee_team_forbidden');
    expect(() =>
      committeeBallotDrafts(result, 'retained', ['missing']),
    ).toThrow('draft_not_approved');
    expect(() =>
      committeeBallotDrafts(result, 'retained', ['approved', 'approved']),
    ).toThrow('invalid_team_ballot');
    for (const state of [
      'drafting',
      'waiting',
      'changes-requested',
      'signing',
    ] as const) {
      const draft = {
        ...approved,
        state,
        changeComment: 'Revise',
        signingTxId: 'tx',
      };
      expect(() =>
        committeeBallotDrafts(
          { ...result, team: { ...result.team, drafts: { test: draft } } },
          'retained',
          ['test'],
        ),
      ).toThrow('draft_not_approved');
    }
  });
});
