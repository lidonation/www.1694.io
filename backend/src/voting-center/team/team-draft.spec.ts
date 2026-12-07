import { describe, expect, it } from 'vitest';
import { updateTeamDraft, type TeamDraft } from './team-draft';

const draft: TeamDraft = {
  revision: 1,
  version: 1,
  author: 'alice',
  savedAt: '2026-12-07T12:00:00Z',
  choice: 'yes',
  rationale: 'Draft rationale',
  checklist: {
    version: 1,
    actionType: 'info',
    include: true,
    answers: { 'article.i': { mark: 'yes', comment: 'Checked' } },
  },
  state: 'drafting',
  approvals: [],
};
const roles = new Map([
  ['alice', ['signer'] as const],
  ['bob', ['approver'] as const],
  ['chao', ['approver'] as const],
  ['dee', ['drafter'] as const],
]);
const policy = { roles, approvalsRequired: 2 };
const now = '2026-12-07T12:15:00Z';
const waiting = { ...draft, revision: 2, state: 'waiting' as const };
const save = {
  type: 'save' as const,
  baseRevision: 1,
  choice: 'no' as const,
  rationale: 'Updated rationale',
  checklist: {
    ...draft.checklist,
    answers: { 'article.i': { mark: null, comment: '' } },
  },
};

describe('team draft workflow', () => {
  it('rejects a stale change with the latest author and time for a 409', () => {
    expect(updateTeamDraft(waiting, save, 'alice', policy, now)).toEqual({
      ok: false,
      reason: 'conflict',
      currentRevision: 2,
      currentAuthor: draft.author,
      currentSavedAt: draft.savedAt,
    });
  });

  it('does not disclose draft versions to non-members', () => {
    expect(updateTeamDraft(waiting, save, 'stranger', policy, now)).toEqual({
      ok: false,
      reason: 'forbidden',
    });
  });

  it('requires two distinct current approvers and never counts the author', () => {
    const approve = { type: 'approve' as const, baseRevision: 2 };
    expect(updateTeamDraft(waiting, approve, 'alice', policy, now)).toEqual({
      ok: false,
      reason: 'forbidden',
    });
    const first = updateTeamDraft(waiting, approve, 'bob', policy, now);
    expect(first).toMatchObject({
      ok: true,
      draft: { state: 'waiting', approvals: ['bob'] },
    });
    if (!first.ok) throw new Error('Expected approval');
    const next = { ...approve, baseRevision: first.draft.revision };
    expect(updateTeamDraft(first.draft, next, 'bob', policy, now)).toEqual(
      first,
    );
    expect(
      updateTeamDraft(first.draft, next, 'chao', policy, now),
    ).toMatchObject({
      ok: true,
      draft: { state: 'approved', approvals: ['bob', 'chao'], version: 1 },
    });
    const changed = { ...policy, roles: new Map(roles) };
    changed.roles.delete('bob');
    expect(
      updateTeamDraft(first.draft, next, 'chao', changed, now),
    ).toMatchObject({
      ok: true,
      draft: { state: 'waiting', approvals: ['chao'] },
    });
  });

  it('send for approval is author-only and a change request clears prior approvals', () => {
    const send = { type: 'request-approval' as const, baseRevision: 1 };
    expect(updateTeamDraft(draft, send, 'dee', policy, now)).toEqual({
      ok: false,
      reason: 'forbidden',
    });
    expect(updateTeamDraft(draft, send, 'alice', policy, now)).toMatchObject({
      ok: true,
      draft: waiting,
    });
    expect(
      updateTeamDraft(
        { ...waiting, approvals: ['bob'] },
        {
          type: 'request-changes',
          baseRevision: 2,
          comment: '  Explain the vote.  ',
        },
        'chao',
        policy,
        now,
      ),
    ).toMatchObject({
      ok: true,
      draft: {
        state: 'changes-requested',
        approvals: [],
        changeComment: 'Explain the vote.',
      },
    });
  });

  it('requires confirmation to edit a signing draft, then returns the transaction to discard', () => {
    const signing: TeamDraft = {
      ...draft,
      state: 'signing',
      signingTxId: 'aa'.repeat(32),
      approvals: ['bob', 'chao'],
    };
    expect(updateTeamDraft(signing, save, 'dee', policy, now)).toEqual({
      ok: false,
      reason: 'confirmation-required',
    });
    expect(
      updateTeamDraft(
        signing,
        { ...save, confirmReset: true },
        'dee',
        policy,
        now,
      ),
    ).toEqual({
      ok: true,
      discardedTxId: signing.signingTxId,
      draft: {
        state: 'drafting',
        revision: 2,
        version: 2,
        author: 'dee',
        savedAt: now,
        choice: save.choice,
        rationale: save.rationale,
        checklist: save.checklist,
        approvals: [],
      },
    });
  });
});
